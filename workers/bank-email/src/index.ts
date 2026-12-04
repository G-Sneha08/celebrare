import PostalMime from "postal-mime";
import type { Email } from "postal-mime";
import {
  parseRecipientAlias,
  signBankEmailBody,
  type BankEmailAuthentication,
  type BankEmailPayload,
  type BankTransactionCandidate,
} from "../../../src/lib/bank-email/protocol";
import { parseCloudflareAuthenticationResults } from "./authentication";
import { parseWithBankAdapters } from "./adapters/registry";

const MAX_EMAIL_BYTES = 512 * 1024;
const MAX_HEADERS_BYTES = 32 * 1024;

export type BankEmailWorkerEnvironment = {
  BACKEND_URL: string;
  BANK_EMAIL_DOMAIN: string;
  WORKER_HMAC_SECRET: string;
};

export type CloudflareEmailMessage = {
  from: string;
  to: string;
  raw: ReadableStream<Uint8Array>;
  rawSize: number;
};

type WorkerDependencies = {
  fetch: typeof fetch;
  now: () => number;
  createNonce: () => string;
};

const unavailableAuthentication: BankEmailAuthentication = {
  authservId: null,
  spf: "unavailable",
  dkim: "unavailable",
  dmarc: "unavailable",
};

function getMailboxAddress(email: Email | null): string | null {
  const address = email?.from;
  return address && "address" in address && address.address
    ? address.address.toLowerCase()
    : null;
}

function getPayload(
  message: CloudflareEmailMessage,
  email: Email | null,
  authentication: BankEmailAuthentication,
  bankEmailDomain: string,
): BankEmailPayload {
  const parsed = email ? parseWithBankAdapters(email) : null;
  const transaction: BankTransactionCandidate | null = parsed?.transaction ?? null;

  return {
    recipientAddress: message.to,
    recipientAlias: parseRecipientAlias(message.to, bankEmailDomain),
    envelopeFrom: message.from || null,
    senderEmail: getMailboxAddress(email),
    messageId: email?.messageId ?? null,
    authentication,
    parseStatus: parsed ? "parsed" : "unsupported",
    parserId: parsed?.parserId ?? null,
    transaction,
  };
}

function validateEnvironment(environment: BankEmailWorkerEnvironment): URL {
  if (
    !environment.WORKER_HMAC_SECRET ||
    environment.WORKER_HMAC_SECRET.length < 32 ||
    !environment.BACKEND_URL ||
    !environment.BANK_EMAIL_DOMAIN
  ) {
    throw new Error("Bank email Worker configuration is incomplete.");
  }

  const backendUrl = new URL(environment.BACKEND_URL);
  const localHttp =
    backendUrl.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(backendUrl.hostname);
  if (backendUrl.protocol !== "https:" && !localHttp) {
    throw new Error("Bank email backend URL must use HTTPS.");
  }

  return backendUrl;
}

export async function handleIncomingBankEmail(
  message: CloudflareEmailMessage,
  environment: BankEmailWorkerEnvironment,
  dependencies: WorkerDependencies = {
    fetch,
    now: Date.now,
    createNonce: () => crypto.randomUUID(),
  },
): Promise<void> {
  const backendUrl = validateEnvironment(environment);
  let email: Email | null = null;
  let authentication = unavailableAuthentication;

  if (message.rawSize <= MAX_EMAIL_BYTES) {
    try {
      email = await PostalMime.parse(message.raw, {
        maxHeadersSize: MAX_HEADERS_BYTES,
        maxNestingDepth: 20,
        maxPartCount: 100,
        maxRfc822NestingDepth: 1,
        maxForwardedAddresses: 100,
      });
      authentication = parseCloudflareAuthenticationResults(email.headers);
    } catch {
      email = null;
    }
  }

  const payload = getPayload(
    message,
    email,
    authentication,
    environment.BANK_EMAIL_DOMAIN,
  );
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(dependencies.now() / 1000));
  const nonce = dependencies.createNonce();
  const signature = await signBankEmailBody(
    environment.WORKER_HMAC_SECRET,
    timestamp,
    nonce,
    body,
  );
  const endpoint = new URL("/api/bank-email", backendUrl);
  const response = await dependencies.fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-celebrare-timestamp": timestamp,
      "x-celebrare-nonce": nonce,
      "x-celebrare-signature": signature,
    },
    body,
  });

  if (!response.ok) {
    throw new Error(`Bank email backend rejected processing (${response.status}).`);
  }
}

const worker = {
  email(
    message: CloudflareEmailMessage,
    environment: BankEmailWorkerEnvironment,
    _context: unknown,
  ): Promise<void> {
    void _context;
    return handleIncomingBankEmail(message, environment);
  },
};

export default worker;
