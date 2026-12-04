import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import PostalMime from "postal-mime";
import { bankAdapters, parseWithBankAdapters } from "../workers/bank-email/src/adapters/registry";
import {
  amountTextToPaise,
  testDataOnlyAdapter,
} from "../workers/bank-email/src/adapters/test-data-only";
import {
  default as bankEmailWorker,
  handleIncomingBankEmail,
  type CloudflareEmailMessage,
} from "../workers/bank-email/src";
import { parseCloudflareAuthenticationResults } from "../workers/bank-email/src/authentication";
import { verifyBankEmailBodySignature } from "@/lib/bank-email/protocol";

const fixtureUrl = new URL(
  "../workers/bank-email/test-fixtures/TEST_DATA_ONLY.synthetic.eml",
  import.meta.url,
);
const secret = "test-worker-secret-that-is-at-least-32-characters";
const nonce = "00000000-0000-4000-8000-000000000001";

describe("bank email adapters", () => {
  it("parses only synthetic test data with integer paise", async () => {
    const source = await readFile(fixtureUrl, "utf8");
    const email = await PostalMime.parse(source);
    const parsed = testDataOnlyAdapter.parse(email);

    expect(testDataOnlyAdapter.matches(email)).toBe(true);
    expect(parsed).toMatchObject({
      transactionId: "TEST-TRANSACTION-0001",
      amountPaise: 9000,
      creditedUpiId: "test@bank.invalid",
      payerUpiId: "guest@bank.invalid",
      paymentReference: "TEST-PAYMENT-0001",
      transactionAt: "2026-11-30T06:33:00.000Z",
      timestampTrustworthy: true,
    });
    expect(amountTextToPaise("INR 90.01")).toBe(9001);
    expect(amountTextToPaise("INR 90.001")).toBeNull();
    expect(amountTextToPaise("INR 0")).toBeNull();
  });

  it("does not load the test adapter in the production registry", async () => {
    const source = await readFile(fixtureUrl, "utf8");
    const email = await PostalMime.parse(source);

    expect(bankAdapters).toEqual([]);
    expect(parseWithBankAdapters(email)).toBeNull();
  });

  it("extracts trusted Cloudflare results from parsed MIME headers", async () => {
    const source = await readFile(fixtureUrl, "utf8");
    const email = await PostalMime.parse(source);

    expect(parseCloudflareAuthenticationResults(email.headers)).toEqual({
      authservId: "mx.cloudflare.net",
      spf: "pass",
      dkim: "pass",
      dmarc: "pass",
    });
  });
});

describe("Cloudflare email Worker", () => {
  it("uses Cloudflare's message, environment, and execution-context handler signature", async () => {
    const source = await readFile(fixtureUrl, "utf8");
    const responseBody = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const body = await request.text();
      const timestamp = request.headers.get("x-celebrare-timestamp") ?? "";
      const requestNonce = request.headers.get("x-celebrare-nonce") ?? "";
      const signature = request.headers.get("x-celebrare-signature") ?? "";

      expect(request.url).toBe("https://celebrare.example.com/api/bank-email");
      expect(timestamp).toBe("1796040180");
      expect(requestNonce).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      expect(
        await verifyBankEmailBodySignature(
          secret,
          timestamp,
          requestNonce,
          body,
          signature,
        ),
      ).toBe(true);
      expect(JSON.parse(body)).toMatchObject({
        recipientAlias: "0123456789abcdef0123456789abcdef",
        parseStatus: "unsupported",
        authentication: {
          authservId: "mx.cloudflare.net",
          spf: "pass",
          dkim: "pass",
          dmarc: "pass",
        },
      });

      return new Response(null, { status: 202 });
    }) as typeof fetch;
    const message: CloudflareEmailMessage = {
      from: "test-sender@example.invalid",
      to: "0123456789abcdef0123456789abcdef@incoming.example.invalid",
      raw: new Response(source).body!,
      rawSize: new TextEncoder().encode(source).byteLength,
    };

    vi.useFakeTimers();
    vi.setSystemTime(new Date(1_796_040_180_000));
    vi.stubGlobal("fetch", responseBody);

    try {
      await expect(
        bankEmailWorker.email(
          message,
          {
            BACKEND_URL: "https://celebrare.example.com",
            BANK_EMAIL_DOMAIN: "incoming.example.invalid",
            WORKER_HMAC_SECRET: secret,
          },
          {
            waitUntil: vi.fn(),
            passThroughOnException: vi.fn(),
          },
        ),
      ).resolves.toBeUndefined();
      expect(responseBody).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("signs a parsed, unsupported message and posts the authenticated payload", async () => {
    const source = await readFile(fixtureUrl, "utf8");
    const responseBody = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const body = await request.text();
      const timestamp = request.headers.get("x-celebrare-timestamp") ?? "";
      const requestNonce = request.headers.get("x-celebrare-nonce") ?? "";
      const signature = request.headers.get("x-celebrare-signature") ?? "";

      expect(request.url).toBe(
        "https://celebrare.example.com/api/bank-email",
      );
      expect(request.method).toBe("POST");
      expect(request.headers.get("content-type")).toBe("application/json");
      expect(timestamp).toBe("1796040180");
      expect(requestNonce).toBe(nonce);
      expect(signature).toMatch(/^v1=[a-f0-9]{64}$/i);
      expect(
        await verifyBankEmailBodySignature(
          secret,
          timestamp,
          requestNonce,
          body,
          signature,
        ),
      ).toBe(true);
      expect(JSON.parse(body)).toMatchObject({
        recipientAddress:
          "0123456789abcdef0123456789abcdef@incoming.example.invalid",
        recipientAlias: "0123456789abcdef0123456789abcdef",
        envelopeFrom: "test-sender@example.invalid",
        senderEmail: "test-sender@example.invalid",
        messageId: "<test-data-only-001@example.invalid>",
        parseStatus: "unsupported",
        parserId: null,
        transaction: null,
        authentication: {
          authservId: "mx.cloudflare.net",
          spf: "pass",
          dkim: "pass",
          dmarc: "pass",
        },
      });

      return new Response(null, { status: 202 });
    }) as typeof fetch;
    const message: CloudflareEmailMessage = {
      from: "test-sender@example.invalid",
      to: "0123456789abcdef0123456789abcdef@incoming.example.invalid",
      raw: new Response(source).body!,
      rawSize: new TextEncoder().encode(source).byteLength,
    };

    await expect(
      handleIncomingBankEmail(
        message,
        {
          BACKEND_URL: "https://celebrare.example.com",
          BANK_EMAIL_DOMAIN: "incoming.example.invalid",
          WORKER_HMAC_SECRET: secret,
        },
        {
          fetch: responseBody,
          now: () => 1_796_040_180_000,
          createNonce: () => nonce,
        },
      ),
    ).resolves.toBeUndefined();
    expect(responseBody).toHaveBeenCalledOnce();
  });

  it("does not parse or trust an email whose declared size exceeds the limit", async () => {
    const source = await readFile(fixtureUrl, "utf8");
    const responseBody = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const body = await request.text();
      const timestamp = request.headers.get("x-celebrare-timestamp") ?? "";
      const requestNonce = request.headers.get("x-celebrare-nonce") ?? "";
      const signature = request.headers.get("x-celebrare-signature") ?? "";

      expect(
        await verifyBankEmailBodySignature(
          secret,
          timestamp,
          requestNonce,
          body,
          signature,
        ),
      ).toBe(true);
      expect(JSON.parse(body)).toMatchObject({
        recipientAlias: "0123456789abcdef0123456789abcdef",
        senderEmail: null,
        messageId: null,
        parseStatus: "unsupported",
        parserId: null,
        transaction: null,
        authentication: {
          authservId: null,
          spf: "unavailable",
          dkim: "unavailable",
          dmarc: "unavailable",
        },
      });

      return new Response(null, { status: 202 });
    }) as typeof fetch;

    await expect(
      handleIncomingBankEmail(
        {
          from: "test-sender@example.invalid",
          to: "0123456789abcdef0123456789abcdef@incoming.example.invalid",
          raw: new Response(source).body!,
          rawSize: 512 * 1024 + 1,
        },
        {
          BACKEND_URL: "https://celebrare.example.com",
          BANK_EMAIL_DOMAIN: "incoming.example.invalid",
          WORKER_HMAC_SECRET: secret,
        },
        {
          fetch: responseBody,
          now: () => 1_796_040_180_000,
          createNonce: () => nonce,
        },
      ),
    ).resolves.toBeUndefined();
    expect(responseBody).toHaveBeenCalledOnce();
  });

  it("fails when the backend rejects processing", async () => {
    const source = await readFile(fixtureUrl, "utf8");

    await expect(
      handleIncomingBankEmail(
        {
          from: "test-sender@example.invalid",
          to: "0123456789abcdef0123456789abcdef@incoming.example.invalid",
          raw: new Response(source).body!,
          rawSize: new TextEncoder().encode(source).byteLength,
        },
        {
          BACKEND_URL: "https://celebrare.example.com",
          BANK_EMAIL_DOMAIN: "incoming.example.invalid",
          WORKER_HMAC_SECRET: secret,
        },
        {
          fetch: vi.fn(async () => new Response(null, { status: 401 })),
          now: () => 1_796_040_180_000,
          createNonce: () => nonce,
        },
      ),
    ).rejects.toThrow("backend rejected processing");
  });
});
