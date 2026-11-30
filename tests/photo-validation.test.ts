import { describe, expect, it } from "vitest";
import { detectImageMime } from "../src/lib/photos/image-validation";
import {
  MAX_PHOTO_BYTES,
  parsePriceToPaise,
  photoUpdateSchema,
  photoUploadIntentSchema,
} from "../src/lib/validations/photo";

describe("photo upload validation", () => {
  it("accepts supported, size-bounded image upload metadata", () => {
    expect(
      photoUploadIntentSchema.safeParse({
        eventId: "b5e257d8-68d9-4bb3-9013-908e61bfc0e2",
        fileType: "image/jpeg",
        fileSize: MAX_PHOTO_BYTES,
        pricePaise: 25000,
      }).success,
    ).toBe(true);
  });

  it("rejects unsupported types, empty files, excessive size, and invalid prices", () => {
    const base = {
      eventId: "b5e257d8-68d9-4bb3-9013-908e61bfc0e2",
      fileType: "image/jpeg",
      fileSize: 1,
      pricePaise: 1,
    };

    expect(
      photoUploadIntentSchema.safeParse({ ...base, fileType: "image/heic" })
        .success,
    ).toBe(false);
    expect(
      photoUploadIntentSchema.safeParse({ ...base, fileSize: 0 }).success,
    ).toBe(false);
    expect(
      photoUploadIntentSchema.safeParse({
        ...base,
        fileSize: MAX_PHOTO_BYTES + 1,
      }).success,
    ).toBe(false);
    expect(
      photoUploadIntentSchema.safeParse({ ...base, pricePaise: 0 }).success,
    ).toBe(false);
  });

  it("converts INR prices exactly to paise and rejects invalid precision", () => {
    expect(parsePriceToPaise("250")).toBe(25000);
    expect(parsePriceToPaise("0.01")).toBe(1);
    expect(parsePriceToPaise("1.2")).toBe(120);
    expect(parsePriceToPaise("0")).toBeNull();
    expect(parsePriceToPaise("1.001")).toBeNull();
    expect(parsePriceToPaise("2,50")).toBeNull();
  });

  it("validates photo edits and converts their price to paise", () => {
    const result = photoUpdateSchema.safeParse({
      eventId: "b5e257d8-68d9-4bb3-9013-908e61bfc0e2",
      photoId: "465118d6-3f67-4c0d-bfa1-57d5a39a8144",
      priceRupees: "42.50",
      isVisible: "false",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.priceRupees).toBe(4250);
      expect(result.data.isVisible).toBe(false);
    }

    expect(
      photoUpdateSchema.safeParse({
        eventId: "b5e257d8-68d9-4bb3-9013-908e61bfc0e2",
        photoId: "465118d6-3f67-4c0d-bfa1-57d5a39a8144",
        priceRupees: "0",
        isVisible: "true",
      }).success,
    ).toBe(false);
  });
});

describe("server image signature validation", () => {
  it("recognizes JPEG, PNG, WebP, and AVIF magic bytes", () => {
    expect(detectImageMime(Uint8Array.from([0xff, 0xd8, 0xff, 0x00]))).toBe(
      "image/jpeg",
    );
    expect(
      detectImageMime(
        Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe("image/png");

    const webp = new Uint8Array(12);
    webp.set(new TextEncoder().encode("RIFF"), 0);
    webp.set(new TextEncoder().encode("WEBP"), 8);
    expect(detectImageMime(webp)).toBe("image/webp");

    const avif = new Uint8Array(16);
    avif.set(new TextEncoder().encode("ftyp"), 4);
    avif.set(new TextEncoder().encode("avif"), 8);
    expect(detectImageMime(avif)).toBe("image/avif");
  });

  it("rejects data that does not match an allowed image signature", () => {
    expect(detectImageMime(new TextEncoder().encode("<script>bad</script>"))).toBe(
      null,
    );
    expect(detectImageMime(new Uint8Array([0xff, 0xd8]))).toBe(null);
  });
});
