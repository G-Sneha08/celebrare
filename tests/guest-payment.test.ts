import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  rpc: vi.fn(),
  storageFrom: vi.fn(),
  createSignedUrl: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mocks.createAdminClient,
}));

import {
  getGuestPaymentRequest,
  getGuestPurchasedPhotos,
} from "../src/services/guest-payment";

const requestId = "a41b1bb3-baae-4e8d-a4b3-e7c3456aa1b3";
const guestSessionId = "b5e257d8-68d9-4bb3-9013-908e61bfc0e2";
const paymentRequest = {
  request_id: requestId,
  event_slug: "maya-and-arjun-wedding",
  event_name: "Maya and Arjun",
  photographer_name: "Photographer",
  payee_upi_id: "photographer@bank",
  guest_email: "guest@example.com",
  amount_paise: 9000,
  payment_reference: "C0123456789ABCDEF0123456789ABCDEF",
  transaction_reference: "T0123456789ABCDEF0123456789ABCDEF",
  status: "PENDING" as const,
  created_at: "2026-11-30T12:00:00.000Z",
  expires_at: "2026-11-30T12:05:00.000Z",
  server_now: "2026-11-30T12:00:00.000Z",
};

describe("guest payment request retrieval", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createAdminClient.mockReturnValue({
      rpc: mocks.rpc,
      storage: { from: mocks.storageFrom },
    });
    mocks.storageFrom.mockReturnValue({
      createSignedUrl: mocks.createSignedUrl,
    });
    mocks.createSignedUrl.mockImplementation(async (path: string) => ({
      data: { signedUrl: `https://storage.example/${path}?token=temporary` },
      error: null,
    }));
  });

  it("does not retrieve items when the request RPC rejects the guest session", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    await expect(
      getGuestPaymentRequest(requestId, guestSessionId),
    ).resolves.toBeNull();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith("get_guest_payment_request", {
      p_request_id: requestId,
      p_guest_session_id: guestSessionId,
    });
  });

  it("returns only item IDs and prices through the same session-bound RPC", async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: [paymentRequest], error: null })
      .mockResolvedValueOnce({
        data: [{ photo_id: "photo-id", unit_price_paise: 9000 }],
        error: null,
      });

    await expect(
      getGuestPaymentRequest(requestId, guestSessionId),
    ).resolves.toEqual({
      request: paymentRequest,
      items: [{ photoId: "photo-id", pricePaise: 9000 }],
    });
    expect(mocks.rpc).toHaveBeenNthCalledWith(
      2,
      "get_guest_payment_request_items",
      {
        p_request_id: requestId,
        p_guest_session_id: guestSessionId,
      },
    );
  });

  it("does not sign originals when the session has no paid purchase", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    await expect(
      getGuestPurchasedPhotos(requestId, guestSessionId),
    ).resolves.toEqual([]);
    expect(mocks.rpc).toHaveBeenCalledWith("get_guest_purchased_photos", {
      p_request_id: requestId,
      p_guest_session_id: guestSessionId,
    });
    expect(mocks.storageFrom).not.toHaveBeenCalled();
  });

  it("signs only paths returned by the session-bound purchase RPC", async () => {
    const photographerId = "9a7f6621-64b9-40ad-a563-d1b438e262fa";
    const eventId = "1b174f13-4735-4c33-9efb-fc85916a8041";
    const photoId = "d2736f5f-d5cd-4232-96a1-e002c0f7d252";
    const originalPath = `${photographerId}/${eventId}/${photoId}-original.jpg`;
    const previewPath = `${photographerId}/${eventId}/${photoId}-preview.webp`;
    mocks.rpc.mockResolvedValue({
      data: [{
        photo_id: photoId,
        photographer_id: photographerId,
        event_id: eventId,
        original_path: originalPath,
        preview_path: previewPath,
      }],
      error: null,
    });

    await expect(
      getGuestPurchasedPhotos(requestId, guestSessionId),
    ).resolves.toEqual([{
      photoId,
      previewUrl: `https://storage.example/${previewPath}?token=temporary`,
      downloadUrl: `https://storage.example/${originalPath}?token=temporary`,
    }]);
    expect(mocks.storageFrom).toHaveBeenCalledWith("photo-originals");
    expect(mocks.createSignedUrl).toHaveBeenNthCalledWith(
      1,
      originalPath,
      300,
      { download: "photograph-1.jpg" },
    );
    expect(mocks.createSignedUrl).toHaveBeenNthCalledWith(
      2,
      previewPath,
      300,
    );
  });

  it("does not sign storage paths that fail photographer/event ownership checks", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{
        photo_id: "d2736f5f-d5cd-4232-96a1-e002c0f7d252",
        photographer_id: "9a7f6621-64b9-40ad-a563-d1b438e262fa",
        event_id: "1b174f13-4735-4c33-9efb-fc85916a8041",
        original_path: "another-photographer/another-event/photo-original.jpg",
        preview_path: null,
      }],
      error: null,
    });

    await expect(
      getGuestPurchasedPhotos(requestId, guestSessionId),
    ).rejects.toThrow("storage ownership is invalid");
    expect(mocks.storageFrom).not.toHaveBeenCalled();
  });

  it("does not sign another photo's original path within the same event", async () => {
    const photographerId = "9a7f6621-64b9-40ad-a563-d1b438e262fa";
    const eventId = "1b174f13-4735-4c33-9efb-fc85916a8041";
    mocks.rpc.mockResolvedValue({
      data: [{
        photo_id: "d2736f5f-d5cd-4232-96a1-e002c0f7d252",
        photographer_id: photographerId,
        event_id: eventId,
        original_path:
          `${photographerId}/${eventId}/another-photo-original.jpg`,
        preview_path: null,
      }],
      error: null,
    });

    await expect(
      getGuestPurchasedPhotos(requestId, guestSessionId),
    ).rejects.toThrow("storage ownership is invalid");
    expect(mocks.storageFrom).not.toHaveBeenCalled();
  });

  it("does not sign nested or non-canonical paths for a selected photo", async () => {
    const photographerId = "9a7f6621-64b9-40ad-a563-d1b438e262fa";
    const eventId = "1b174f13-4735-4c33-9efb-fc85916a8041";
    const photoId = "d2736f5f-d5cd-4232-96a1-e002c0f7d252";
    mocks.rpc.mockResolvedValue({
      data: [{
        photo_id: photoId,
        photographer_id: photographerId,
        event_id: eventId,
        original_path:
          `${photographerId}/${eventId}/${photoId}-original.jpg/another-photo.jpg`,
        preview_path: null,
      }],
      error: null,
    });

    await expect(
      getGuestPurchasedPhotos(requestId, guestSessionId),
    ).rejects.toThrow("storage ownership is invalid");
    expect(mocks.storageFrom).not.toHaveBeenCalled();
  });

  it("does not sign a preview path belonging to another photo", async () => {
    const photographerId = "9a7f6621-64b9-40ad-a563-d1b438e262fa";
    const eventId = "1b174f13-4735-4c33-9efb-fc85916a8041";
    mocks.rpc.mockResolvedValue({
      data: [{
        photo_id: "d2736f5f-d5cd-4232-96a1-e002c0f7d252",
        photographer_id: photographerId,
        event_id: eventId,
        original_path:
          `${photographerId}/${eventId}/d2736f5f-d5cd-4232-96a1-e002c0f7d252-original.jpg`,
        preview_path:
          `${photographerId}/${eventId}/another-photo-preview.webp`,
      }],
      error: null,
    });

    await expect(
      getGuestPurchasedPhotos(requestId, guestSessionId),
    ).rejects.toThrow("storage ownership is invalid");
    expect(mocks.storageFrom).not.toHaveBeenCalled();
  });
});
