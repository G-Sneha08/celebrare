import { describe, expect, it } from "vitest";
import {
  calculateCheckoutAmount,
  MAX_CHECKOUT_AMOUNT_PAISE,
} from "../src/lib/checkout";
import { isExpectedPreviewPath } from "../src/lib/photos/public-preview";
import { guestCheckoutSchema } from "../src/lib/validations/checkout";

const eventSlug = "maya-and-arjun-wedding-a1b2c3";
const firstPhotoId = "465118d6-3f67-4c0d-bfa1-57d5a39a8144";
const secondPhotoId = "b5e257d8-68d9-4bb3-9013-908e61bfc0e2";

describe("guest checkout validation", () => {
  it("trims and validates guest email and selected photo IDs", () => {
    const result = guestCheckoutSchema.safeParse({
      eventSlug,
      guestEmail: "  guest@example.com ",
      photoIds: [firstPhotoId],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.guestEmail).toBe("guest@example.com");
    }
  });

  it("rejects missing photos, duplicate IDs, and invalid email addresses", () => {
    const base = {
      eventSlug,
      guestEmail: "guest@example.com",
      photoIds: [firstPhotoId],
    };

    expect(guestCheckoutSchema.safeParse({ ...base, photoIds: [] }).success).toBe(
      false,
    );
    expect(
      guestCheckoutSchema.safeParse({
        ...base,
        photoIds: [firstPhotoId, firstPhotoId],
      }).success,
    ).toBe(false);
    expect(
      guestCheckoutSchema.safeParse({ ...base, guestEmail: "not-an-email" })
        .success,
    ).toBe(false);
  });
});

describe("server checkout amount calculation", () => {
  it("uses database prices for only the selected photos", () => {
    expect(
      calculateCheckoutAmount(
        [
          { id: firstPhotoId, price_paise: 12550 },
          { id: secondPhotoId, price_paise: 7500 },
        ],
        [secondPhotoId, firstPhotoId],
      ),
    ).toEqual({
      items: [
        { photoId: secondPhotoId, pricePaise: 7500 },
        { photoId: firstPhotoId, pricePaise: 12550 },
      ],
      totalPaise: 20050,
    });
  });

  it("rejects missing, duplicate, or overflowing selections", () => {
    expect(calculateCheckoutAmount([], [firstPhotoId])).toBeNull();
    expect(
      calculateCheckoutAmount(
        [{ id: firstPhotoId, price_paise: 1200 }],
        [firstPhotoId, secondPhotoId],
      ),
    ).toBeNull();
    expect(
      calculateCheckoutAmount(
        [{ id: firstPhotoId, price_paise: 1200 }],
        [firstPhotoId, firstPhotoId],
      ),
    ).toBeNull();
    expect(
      calculateCheckoutAmount(
        [
          { id: firstPhotoId, price_paise: MAX_CHECKOUT_AMOUNT_PAISE },
          { id: secondPhotoId, price_paise: 1 },
        ],
        [firstPhotoId, secondPhotoId],
      ),
    ).toBeNull();
  });
});

describe("public preview object path validation", () => {
  it("permits only the expected preview key for its owner, event, and photo", () => {
    const photographerId = "f5933913-e76a-4a92-a973-b11cb8a4d8c8";
    const eventId = "92c5bb42-f7f2-4d5a-9064-78203547e16e";
    const path = `${photographerId}/${eventId}/${firstPhotoId}-preview.webp`;

    expect(
      isExpectedPreviewPath(path, photographerId, eventId, firstPhotoId),
    ).toBe(true);
    expect(
      isExpectedPreviewPath(
        `${photographerId}/${eventId}/${firstPhotoId}-original.jpg`,
        photographerId,
        eventId,
        firstPhotoId,
      ),
    ).toBe(false);
    expect(
      isExpectedPreviewPath(path, secondPhotoId, eventId, firstPhotoId),
    ).toBe(false);
  });
});
