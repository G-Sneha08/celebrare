import { describe, expect, it } from "vitest";
import {
  hasTrustedCloudflareAuthentication,
  isFreshWebhookTimestamp,
  isValidWebhookNonce,
  parseRecipientAlias,
  signBankEmailBody,
  verifyBankEmailBodySignature,
  type BankEmailAuthentication,
} from "@/lib/bank-email/protocol";
import { parseCloudflareAuthenticationResults } from "../workers/bank-email/src/authentication";

const trustedAuthentication: BankEmailAuthentication = {
  authservId: "mx.cloudflare.net",
  spf: "pass",
  dkim: "pass",
  dmarc: "pass",
};

describe("bank email authentication", () => {
  it("uses only the first Authentication-Results header", () => {
    const authentication = parseCloudflareAuthenticationResults([
      {
        key: "authentication-results",
        originalKey: "Authentication-Results",
        value: "mx.cloudflare.net; spf=fail; dkim=pass; dmarc=pass",
      },
      {
        key: "authentication-results",
        originalKey: "Authentication-Results",
        value: "mx.cloudflare.net; spf=pass; dkim=pass; dmarc=pass",
      },
    ]);

    expect(authentication.spf).toBe("fail");
    expect(hasTrustedCloudflareAuthentication(authentication)).toBe(false);
  });

  it("rejects duplicated authentication methods within the trusted header", () => {
    const authentication = parseCloudflareAuthenticationResults([
      {
        key: "Authentication-Results",
        originalKey: "Authentication-Results",
        value:
          "mx.cloudflare.net; spf=fail; spf=pass; dkim=pass; dmarc=pass",
      },
    ]);

    expect(authentication.spf).toBe("unavailable");
    expect(hasTrustedCloudflareAuthentication(authentication)).toBe(false);
  });

  it("requires the Cloudflare authserv ID and all three passing results", () => {
    expect(hasTrustedCloudflareAuthentication(trustedAuthentication)).toBe(true);
    expect(
      hasTrustedCloudflareAuthentication({
        ...trustedAuthentication,
        authservId: "attacker.example",
      }),
    ).toBe(false);
  });
});

describe("bank email webhook protocol", () => {
  const timestamp = "1796040180";
  const nonce = "00000000-0000-4000-8000-000000000001";

  it("accepts only current timestamps and UUID nonces", () => {
    expect(isFreshWebhookTimestamp(timestamp, Number(timestamp) * 1000)).toBe(true);
    expect(isFreshWebhookTimestamp("not-a-timestamp", Date.now())).toBe(false);
    expect(isValidWebhookNonce(nonce)).toBe(true);
    expect(isValidWebhookNonce("not-a-uuid")).toBe(false);
  });

  it("authenticates the exact signed body and rejects tampering", async () => {
    const secret = "test-worker-secret-that-is-at-least-32-characters";
    const body = '{"parseStatus":"unsupported"}';
    const signature = await signBankEmailBody(secret, timestamp, nonce, body);

    await expect(
      verifyBankEmailBodySignature(secret, timestamp, nonce, body, signature),
    ).resolves.toBe(true);
    await expect(
      verifyBankEmailBodySignature(
        secret,
        timestamp,
        nonce,
        `${body} `,
        signature,
      ),
    ).resolves.toBe(false);
    await expect(
      verifyBankEmailBodySignature(
        "different-secret-that-is-also-long-enough-32",
        timestamp,
        nonce,
        body,
        signature,
      ),
    ).resolves.toBe(false);
  });

  it("routes only valid aliases on the configured domain", () => {
    const alias = "0123456789abcdef0123456789abcdef";

    expect(
      parseRecipientAlias(`${alias}@incoming.example.com`, "incoming.example.com"),
    ).toBe(alias);
    expect(
      parseRecipientAlias(`${alias}@other.example.com`, "incoming.example.com"),
    ).toBeNull();
    expect(
      parseRecipientAlias(`invalid@incoming.example.com`, "incoming.example.com"),
    ).toBeNull();
  });
});
