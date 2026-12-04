import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerEnvironment: vi.fn(),
  processBankEmailNotification: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server-env", () => ({
  getServerEnvironment: mocks.getServerEnvironment,
}));
vi.mock("@/lib/bank-email/processor", () => ({
  processBankEmailNotification: mocks.processBankEmailNotification,
}));

import { POST } from "@/app/api/bank-email/route";
import { POST as demoPost } from "@/app/api/demo/bank-notification/route";
import { submitDemoBankNotification } from "@/lib/bank-email/demo-simulator";
import { signBankEmailBody } from "@/lib/bank-email/protocol";

const secret = "test-worker-secret-that-is-at-least-32-characters";
const demoSecret = "test-demo-secret-that-is-at-least-32-characters";
const nonce = "00000000-0000-4000-8000-000000000001";
const alias = "0123456789abcdef0123456789abcdef";

const demoInput = {
  recipientAddress: `${alias}@incoming.example.invalid`,
  senderEmail: "bank@example.invalid",
  transaction: {
    transactionId: "DEMO-TEST-TRANSACTION",
    amountPaise: 9000,
    creditedUpiId: "merchant@upi",
    payerUpiId: "guest@upi",
    paymentReference: "TEST-PAYMENT-0001",
    transactionAt: "2026-11-30T12:03:00+05:30",
    timestampTrustworthy: true,
  },
};

afterEach(() => {
  vi.unstubAllEnvs();
});

function createPayload() {
  return {
    recipientAddress: `${alias}@incoming.example.invalid`,
    recipientAlias: alias,
    envelopeFrom: "sender@example.invalid",
    senderEmail: "sender@example.invalid",
    messageId: "<test-001@example.invalid>",
    authentication: {
      authservId: "mx.cloudflare.net",
      spf: "pass",
      dkim: "pass",
      dmarc: "pass",
    },
    parseStatus: "unsupported",
    parserId: null,
    transaction: null,
  };
}

async function createRequest(
  body: string,
  signatureOverride?: string,
  contentLength?: string,
) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature =
    signatureOverride ??
    (await signBankEmailBody(secret, timestamp, nonce, body));
  const headers = new Headers({
    "content-type": "application/json",
    "x-celebrare-timestamp": timestamp,
    "x-celebrare-nonce": nonce,
    "x-celebrare-signature": signature,
  });
  if (contentLength !== undefined) {
    headers.set("content-length", contentLength);
  }

  return new Request("https://celebrare.example.com/api/bank-email", {
    method: "POST",
    headers,
    body,
  });
}

async function createDemoRequest(body: string) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = await signBankEmailBody(
    demoSecret,
    timestamp,
    nonce,
    body,
  );

  return new Request("https://celebrare.example.com/api/demo/bank-notification", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-celebrare-timestamp": timestamp,
      "x-celebrare-nonce": nonce,
      "x-celebrare-signature": signature,
    },
    body,
  });
}

describe("bank email API route", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    mocks.getServerEnvironment.mockReturnValue({
      WORKER_HMAC_SECRET: secret,
      DEMO_SIMULATOR_SECRET: demoSecret,
      DEMO_MODE: "true",
      BANK_EMAIL_DOMAIN: "incoming.example.invalid",
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SECRET_KEY: "server-only-test-secret",
    });
    mocks.processBankEmailNotification.mockResolvedValue({
      email_event_id: "00000000-0000-4000-8000-000000000002",
      outcome: "NEEDS_REVIEW",
      outcome_reason: "UNSUPPORTED_BANK_FORMAT",
      transaction_status: "NEEDS_REVIEW",
      payment_request_id: null,
      replayed: false,
    });
  });

  it("rejects a tampered body signature without invoking the processor", async () => {
    const body = JSON.stringify(createPayload());
    const request = await createRequest(body);
    const tampered = new Request(request, {
      body: JSON.stringify({ ...createPayload(), recipientAlias: null }),
    });

    const response = await POST(tampered);

    expect(response.status).toBe(401);
    expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
  });

  it("validates the signed alias and forwards nonce and signed time", async () => {
    const body = JSON.stringify(createPayload());
    const request = await createRequest(body);
    expect(request.headers.has("content-length")).toBe(false);
    const response = await POST(request);

    expect(response.status).toBe(200);
    expect(mocks.processBankEmailNotification).toHaveBeenCalledOnce();
    expect(mocks.processBankEmailNotification).toHaveBeenCalledWith(
      createPayload(),
      nonce,
      expect.stringMatching(/Z$/),
    );
    await expect(response.json()).resolves.toMatchObject({
      accepted: true,
      outcome: "NEEDS_REVIEW",
      replayed: false,
    });
  });

  it("uses the actual body size when Content-Length underreports it", async () => {
    const body = `${JSON.stringify(createPayload())}${" ".repeat(32 * 1024)}`;
    const request = await createRequest(body, undefined, "1");

    const response = await POST(request);

    expect(response.status).toBe(413);
    expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
  });

  it("cancels an oversized body stream without reading the remaining chunks", async () => {
    const body = `${JSON.stringify(createPayload())}${" ".repeat(32 * 1024)}`;
    const signedRequest = await createRequest(body);
    const headers = new Headers(signedRequest.headers);
    const bytes = new TextEncoder().encode(body);
    const chunks = [
      bytes.slice(0, 32 * 1024),
      bytes.slice(32 * 1024, 32 * 1024 + 1),
      bytes.slice(32 * 1024 + 1),
    ];
    let chunksRead = 0;
    let cancelled = false;
    const requestBody = new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks[chunksRead];
        if (!chunk) {
          controller.close();
          return;
        }

        chunksRead += 1;
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    }, { highWaterMark: 0 });
    const requestInit: RequestInit & { duplex: "half" } = {
      method: "POST",
      headers,
      body: requestBody,
      duplex: "half",
    };
    const request = new Request(signedRequest.url, requestInit);

    const response = await POST(request);

    expect(response.status).toBe(413);
    expect(cancelled).toBe(true);
    expect(chunksRead).toBe(2);
    expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
  });

  it("rejects a recipient alias inconsistent with the configured domain", async () => {
    const payload = {
      ...createPayload(),
      recipientAddress: `${alias}@attacker.invalid`,
    };
    const body = JSON.stringify(payload);
    const response = await POST(await createRequest(body));

    expect(response.status).toBe(400);
    expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
  });

  it("rejects client-supplied payment outcomes and status fields", async () => {
    const body = JSON.stringify({
      ...createPayload(),
      outcome: "MATCHED",
      transactionStatus: "PAID",
    });
    const response = await POST(await createRequest(body));

    expect(response.status).toBe(400);
    expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
  });

  it("sends signed demo notifications through the same payment processor", async () => {
    const body = JSON.stringify({
      recipientAddress: `${alias}@incoming.example.invalid`,
      senderEmail: "bank@example.invalid",
      transaction: {
        transactionId: "TEST-TRANSACTION-0001",
        amountPaise: 9000,
        creditedUpiId: "merchant@upi",
        payerUpiId: "guest@upi",
        paymentReference: "TEST-PAYMENT-0001",
        transactionAt: "2026-11-30T12:03:00+05:30",
        timestampTrustworthy: true,
      },
    });

    const response = await demoPost(await createDemoRequest(body));

    expect(response.status).toBe(200);
    expect(mocks.processBankEmailNotification).toHaveBeenCalledOnce();
    expect(mocks.processBankEmailNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        authentication: {
          authservId: "mx.cloudflare.net",
          spf: "pass",
          dkim: "pass",
          dmarc: "pass",
        },
        parserId: "DEMO TEST DATA ONLY",
      }),
      `demo:${nonce}`,
      expect.stringMatching(/Z$/),
      true,
    );
    const responseBody = await response.json();
    expect(responseBody).toMatchObject({
      accepted: true,
      testDataOnly: true,
    });
    expect(JSON.stringify(responseBody)).not.toContain(demoSecret);
  });

  it("does not let a signed browser payload supply trusted authentication", async () => {
    const body = JSON.stringify({
      recipientAddress: `${alias}@incoming.example.invalid`,
      senderEmail: "bank@example.invalid",
      authentication: {
        authservId: "attacker.invalid",
        spf: "pass",
        dkim: "pass",
        dmarc: "pass",
      },
      transaction: {
        transactionId: "DEMO-CLIENT-SUPPLIED",
        amountPaise: 9000,
        creditedUpiId: "merchant@upi",
        payerUpiId: "guest@upi",
        paymentReference: "TEST-PAYMENT-0001",
        transactionAt: "2026-11-30T12:03:00+05:30",
        timestampTrustworthy: true,
      },
    });

    const response = await demoPost(await createDemoRequest(body));

    expect(response.status).toBe(400);
    expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
  });

  it("is unavailable when the application runs in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await demoPost(
      new Request("https://celebrare.example.com/api/demo/bank-notification", {
        method: "POST",
      }),
    );

    expect(response.status).toBe(404);
    expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
  });

  it("is unavailable in development when DEMO_MODE is false", async () => {
    mocks.getServerEnvironment.mockReturnValue({
      DEMO_SIMULATOR_SECRET: demoSecret,
      DEMO_MODE: "false",
      BANK_EMAIL_DOMAIN: "incoming.example.invalid",
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SECRET_KEY: "server-only-test-secret",
    });

    const response = await demoPost(
      new Request("https://celebrare.example.com/api/demo/bank-notification", {
        method: "POST",
      }),
    );

    expect(response.status).toBe(404);
    expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
  });

  it.each([undefined, "short"])(
    "blocks demo API calls when the simulator secret is missing or invalid (%s)",
    async (secretValue) => {
      mocks.getServerEnvironment.mockReturnValue({
        DEMO_SIMULATOR_SECRET: secretValue,
        DEMO_MODE: "true",
        BANK_EMAIL_DOMAIN: "incoming.example.invalid",
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_SECRET_KEY: "server-only-test-secret",
      });

      const response = await demoPost(
        new Request("https://celebrare.example.com/api/demo/bank-notification", {
          method: "POST",
        }),
      );

      expect(response.status).toBe(503);
      expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      name: "production even when demo mode is enabled",
      nodeEnvironment: "production",
      demoMode: "true",
      simulatorSecret: demoSecret,
    },
    {
      name: "development when demo mode is disabled",
      nodeEnvironment: "development",
      demoMode: "false",
      simulatorSecret: demoSecret,
    },
    {
      name: "development with a missing secret",
      nodeEnvironment: "development",
      demoMode: "true",
      simulatorSecret: undefined,
    },
    {
      name: "development with a short secret",
      nodeEnvironment: "development",
      demoMode: "true",
      simulatorSecret: "short",
    },
  ])("blocks the server simulator: $name", async ({
    nodeEnvironment,
    demoMode,
    simulatorSecret,
  }) => {
    vi.stubEnv("NODE_ENV", nodeEnvironment);
    mocks.getServerEnvironment.mockReturnValue({
      DEMO_SIMULATOR_SECRET: simulatorSecret,
      DEMO_MODE: demoMode,
      BANK_EMAIL_DOMAIN: "incoming.example.invalid",
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SECRET_KEY: "server-only-test-secret",
    });

    await expect(submitDemoBankNotification(demoInput)).resolves.toMatchObject({
      success: false,
    });
    expect(mocks.processBankEmailNotification).not.toHaveBeenCalled();
  });

  it("allows the server simulator only with development mode, DEMO_MODE, and a valid secret", async () => {
    const result = await submitDemoBankNotification(demoInput);

    expect(result).toMatchObject({
      success: true,
      outcome: "NEEDS_REVIEW",
      transactionStatus: "NEEDS_REVIEW",
    });
    expect(mocks.processBankEmailNotification).toHaveBeenCalledOnce();
  });
});
