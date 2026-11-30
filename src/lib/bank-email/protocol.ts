export type AuthenticationStatus =
  | "pass"
  | "fail"
  | "softfail"
  | "neutral"
  | "none"
  | "temperror"
  | "permerror"
  | "unavailable";

export type BankEmailAuthentication = {
  authservId: string | null;
  spf: AuthenticationStatus;
  dkim: AuthenticationStatus;
  dmarc: AuthenticationStatus;
};

export type BankTransactionCandidate = {
  transactionId: string | null;
  amountPaise: number | null;
  creditedUpiId: string | null;
  payerUpiId: string | null;
  paymentReference: string | null;
  transactionAt: string | null;
  timestampTrustworthy: boolean;
};

export type BankEmailPayload = {
  recipientAddress: string;
  recipientAlias: string | null;
  envelopeFrom: string | null;
  senderEmail: string | null;
  messageId: string | null;
  authentication: BankEmailAuthentication;
  parseStatus: "parsed" | "unsupported";
  parserId: string | null;
  transaction: BankTransactionCandidate | null;
};

export const MAX_WEBHOOK_CLOCK_SKEW_SECONDS = 5 * 60;

const NONCE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CLOUDFLARE_AUTHSERV_ID = "mx.cloudflare.net";

export function hasTrustedCloudflareAuthentication(
  authentication: BankEmailAuthentication,
): boolean {
  return (
    authentication.authservId?.toLowerCase() === CLOUDFLARE_AUTHSERV_ID &&
    authentication.spf === "pass" &&
    authentication.dkim === "pass" &&
    authentication.dmarc === "pass"
  );
}

export function parseRecipientAlias(
  recipientAddress: string,
  expectedDomain: string,
): string | null {
  const [alias, domain, ...extra] = recipientAddress.trim().toLowerCase().split("@");
  const normalizedDomain = expectedDomain.trim().toLowerCase();

  if (
    !alias ||
    !domain ||
    extra.length > 0 ||
    !normalizedDomain ||
    domain !== normalizedDomain ||
    !/^[a-f0-9]{32}$/.test(alias)
  ) {
    return null;
  }

  return alias;
}

export function isValidWebhookNonce(value: string): boolean {
  return NONCE_PATTERN.test(value);
}

export function isFreshWebhookTimestamp(value: string, nowMs: number): boolean {
  if (!/^\d{10}$/.test(value)) {
    return false;
  }

  const timestamp = Number(value);
  return (
    Number.isSafeInteger(timestamp) &&
    Math.abs(Math.floor(nowMs / 1000) - timestamp) <=
      MAX_WEBHOOK_CLOCK_SKEW_SECONDS
  );
}

function signingInput(timestamp: string, nonce: string, body: string): string {
  return `v1\n${timestamp}\n${nonce}\n${body}`;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value: string): Uint8Array | null {
  if (!/^[a-f0-9]{64}$/i.test(value)) {
    return null;
  }

  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

export async function signBankEmailBody(
  secret: string,
  timestamp: string,
  nonce: string,
  body: string,
): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await importHmacKey(secret),
    new TextEncoder().encode(signingInput(timestamp, nonce, body)),
  );

  return `v1=${toHex(new Uint8Array(signature))}`;
}

export async function verifyBankEmailBodySignature(
  secret: string,
  timestamp: string,
  nonce: string,
  body: string,
  signature: string,
): Promise<boolean> {
  const match = /^v1=([a-f0-9]{64})$/i.exec(signature);
  const bytes = match ? fromHex(match[1]) : null;

  if (!bytes) {
    return false;
  }

  const signatureBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(signatureBuffer).set(bytes);

  return crypto.subtle.verify(
    "HMAC",
    await importHmacKey(secret),
    signatureBuffer,
    new TextEncoder().encode(signingInput(timestamp, nonce, body)),
  );
}
