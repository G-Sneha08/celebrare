import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import PostalMime from "postal-mime";
import { bankAdapters, parseWithBankAdapters } from "../workers/bank-email/src/adapters/registry";
import {
  amountTextToPaise,
  testDataOnlyAdapter,
} from "../workers/bank-email/src/adapters/test-data-only";
import {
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
    expect(parsed?.amountPaise).toBe(9000);
    expect(parsed?.timestampTrustworthy).toBe(true);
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
  it("signs a parsed, unsupported message and posts the authenticated payload", async () => {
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
        parseStatus: "unsupported",
        parserId: null,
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
