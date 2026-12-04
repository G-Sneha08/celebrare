import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { getPaymentRemainingMs } from "../src/lib/payments/payment-status";
import {
  createUpiPaymentUri,
  formatPaiseAsRupees,
} from "../src/lib/payments/upi";
import { guestPaymentRequestSchema } from "../src/lib/validations/checkout";

const eventSlug = "maya-and-arjun-wedding-a1b2c3";
const firstPhotoId = "465118d6-3f67-4c0d-bfa1-57d5a39a8144";
const secondPhotoId = "b5e257d8-68d9-4bb3-9013-908e61bfc0e2";
const idempotencyKey = "f5933913-e76a-4a92-a973-b11cb8a4d8c8";

describe("guest payment request input", () => {
  it("accepts a complete request with one quote per selected photograph", () => {
    const result = guestPaymentRequestSchema.safeParse({
      eventSlug,
      guestEmail: " guest@example.com ",
      photoIds: [firstPhotoId, secondPhotoId],
      idempotencyKey,
      quotedItems: [
        { photoId: firstPhotoId, pricePaise: 12550 },
        { photoId: secondPhotoId, pricePaise: 7500 },
      ],
      amountPaise: 1,
      upiId: "attacker@upi",
      status: "PAID",
      quantity: 999,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty("amountPaise");
      expect(result.data).not.toHaveProperty("upiId");
      expect(result.data).not.toHaveProperty("status");
      expect(result.data).not.toHaveProperty("quantity");
    }
  });

  it("rejects duplicate selections, a missing quote, and mismatched photo IDs", () => {
    const base = {
      eventSlug,
      guestEmail: "guest@example.com",
      photoIds: [firstPhotoId],
      idempotencyKey,
      quotedItems: [{ photoId: firstPhotoId, pricePaise: 100 }],
    };

    expect(
      guestPaymentRequestSchema.safeParse({
        ...base,
        photoIds: [firstPhotoId, firstPhotoId],
      }).success,
    ).toBe(false);
    expect(
      guestPaymentRequestSchema.safeParse({
        ...base,
        quotedItems: [],
      }).success,
    ).toBe(false);
    expect(
      guestPaymentRequestSchema.safeParse({
        ...base,
        quotedItems: [{ photoId: secondPhotoId, pricePaise: 100 }],
      }).success,
    ).toBe(false);
  });
});

describe("direct UPI payment details", () => {
  it("creates an encoded payment URI using an exact integer-paise amount", async () => {
    const uri = createUpiPaymentUri({
      upiId: "photographer@bank",
      payeeName: "Riya & Co",
      amountPaise: 12345,
      paymentReference: "C0123456789ABCDEF0123456789ABCDEF",
      transactionReference: "T0123456789ABCDEF0123456789ABCDEF",
    });
    const parameters = new URLSearchParams(uri.split("?")[1]);

    expect(uri).toMatch(/^upi:\/\/pay\?/);
    expect(parameters.get("pa")).toBe("photographer@bank");
    expect(parameters.get("pn")).toBe("Riya & Co");
    expect(parameters.get("am")).toBe("123.45");
    expect(parameters.get("cu")).toBe("INR");
    expect(parameters.get("tn")).toBe("C0123456789ABCDEF0123456789ABCDEF");
    expect(parameters.get("tr")).toBe("T0123456789ABCDEF0123456789ABCDEF");

    const qrSegments = QRCode.create(uri).segments;
    const qrPayload = qrSegments
      .map((segment) =>
        typeof segment.data === "string"
          ? segment.data
          : new TextDecoder().decode(segment.data),
      )
      .join("");
    expect(qrPayload).toBe(uri);

    const qrCode = await QRCode.toDataURL(uri, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 260,
    });
    expect(qrCode).toMatch(/^data:image\/png;base64,/);
  });

  it("rejects invalid photographer UPI IDs and formats paise without float math", () => {
    expect(() =>
      createUpiPaymentUri({
        upiId: "not-a-valid-upi",
        payeeName: "Photographer",
        amountPaise: 100,
        paymentReference: "C0123456789ABCDEF0123456789ABCDEF",
        transactionReference: "T0123456789ABCDEF0123456789ABCDEF",
      }),
    ).toThrow("The photographer UPI ID is invalid.");
    expect(formatPaiseAsRupees(123456)).toBe("₹1,234.56");
    expect(formatPaiseAsRupees(1)).toBe("₹0.01");
  });
});

describe("server-authoritative request expiry", () => {
  it("uses the five-minute server timestamp boundary and clamps expired time", () => {
    const createdAt = Date.parse("2026-11-30T12:00:00.000Z");
    const expiresAt = new Date(createdAt + 5 * 60 * 1000).toISOString();

    expect(
      getPaymentRemainingMs(
        expiresAt,
        new Date(createdAt).toISOString(),
      ),
    ).toBe(300_000);
    expect(getPaymentRemainingMs(expiresAt, expiresAt)).toBe(0);
    expect(
      getPaymentRemainingMs(
        expiresAt,
        new Date(createdAt + 5 * 60 * 1000 + 1).toISOString(),
      ),
    ).toBe(0);
  });
});
