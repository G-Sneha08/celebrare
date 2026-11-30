import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  getServerEnvironment: vi.fn(),
  getOrCreateGuestSessionId: vi.fn(),
  getGuestSessionId: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mocks.createAdminClient,
}));
vi.mock("@/lib/server-env", () => ({
  getServerEnvironment: mocks.getServerEnvironment,
}));
vi.mock("@/lib/payments/guest-session", () => ({
  getOrCreateGuestSessionId: mocks.getOrCreateGuestSessionId,
  getGuestSessionId: mocks.getGuestSessionId,
}));

import {
  createGuestPaymentRequestAction,
  prepareGuestCheckoutAction,
  refreshGuestPaymentStatusAction,
} from "../src/app/events/[slug]/actions";

const eventSlug = "maya-and-arjun-wedding-a1b2c3";
const requestId = "a41b1bb3-baae-4e8d-a4b3-e7c3456aa1b3";
const sessionId = "b5e257d8-68d9-4bb3-9013-908e61bfc0e2";
const idempotencyKey = "f5933913-e76a-4a92-a973-b11cb8a4d8c8";
const firstPhotoId = "465118d6-3f67-4c0d-bfa1-57d5a39a8144";
const validInput = {
  eventSlug,
  guestEmail: "guest@example.com",
  photoIds: [firstPhotoId],
  idempotencyKey,
  quotedItems: [{ photoId: firstPhotoId, pricePaise: 12500 }],
};
const paymentRequest = {
  request_id: requestId,
  event_slug: eventSlug,
  event_name: "Maya and Arjun",
  photographer_name: "Photographer",
  payee_upi_id: "photographer@bank",
  guest_email: "guest@example.com",
  amount_paise: 12500,
  payment_reference: "C0123456789ABCDEF0123456789ABCDEF",
  transaction_reference: "T0123456789ABCDEF0123456789ABCDEF",
  status: "PENDING",
  created_at: "2026-11-30T12:00:00.000Z",
  expires_at: "2026-11-30T12:05:00.000Z",
  server_now: "2026-11-30T12:00:00.000Z",
};
const publicGalleryRow = {
  event_id: "event-id",
  event_slug: eventSlug,
  event_name: "Maya and Arjun",
  event_description: null,
  event_date: null,
  event_location: null,
  event_is_active: true,
  photo_id: firstPhotoId,
  photo_preview_path: `photographer-id/event-id/${firstPhotoId}-preview.webp`,
  photo_price_paise: 9000,
};

describe("guest payment server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerEnvironment.mockReturnValue({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SECRET_KEY: "server-only-test-key",
    });
    mocks.getOrCreateGuestSessionId.mockResolvedValue(sessionId);
    mocks.getGuestSessionId.mockResolvedValue(sessionId);
    mocks.createAdminClient.mockReturnValue({ rpc: mocks.rpc });
    mocks.rpc.mockResolvedValue({ data: [paymentRequest], error: null });
  });

  it("creates a payment route using server session data and DB-derived fields", async () => {
    const result = await createGuestPaymentRequestAction(validInput);

    expect(result).toEqual({
      paymentUrl: `/events/${eventSlug}/payment/${requestId}`,
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "create_guest_payment_request",
      expect.objectContaining({
        p_event_slug: eventSlug,
        p_photo_ids: [firstPhotoId],
        p_guest_email: "guest@example.com",
        p_guest_session_id: sessionId,
        p_idempotency_key: idempotencyKey,
        p_expected_prices: [
          { photo_id: firstPhotoId, price_paise: 12500 },
        ],
      }),
    );
    const rpcArguments = mocks.rpc.mock.calls[0][1];
    expect(rpcArguments).not.toHaveProperty("p_amount_paise");
    expect(rpcArguments).not.toHaveProperty("p_payee_upi_id");
    expect(rpcArguments).not.toHaveProperty("p_expires_at");
    expect(rpcArguments).not.toHaveProperty("p_status");
  });

  it("verifies the active event and selected current prices through the public gallery RPC", async () => {
    mocks.rpc.mockResolvedValue({
      data: [publicGalleryRow],
      error: null,
    });

    await expect(
      prepareGuestCheckoutAction({
        eventSlug,
        guestEmail: "guest@example.com",
        photoIds: [firstPhotoId],
      }),
    ).resolves.toEqual({
      checkout: {
        eventName: "Maya and Arjun",
        guestEmail: "guest@example.com",
        items: [{ photoId: firstPhotoId, pricePaise: 9000 }],
        totalPaise: 9000,
      },
    });
    expect(mocks.rpc).toHaveBeenCalledWith("get_public_event_gallery", {
      p_slug: eventSlug,
    });
  });

  it("rejects selected photos absent from the active visible-photo RPC results", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{
        ...publicGalleryRow,
        photo_id: null,
        photo_preview_path: null,
        photo_price_paise: null,
      }],
      error: null,
    });

    await expect(
      prepareGuestCheckoutAction({
        eventSlug,
        guestEmail: "guest@example.com",
        photoIds: [firstPhotoId],
      }),
    ).resolves.toEqual({
      error: "One or more selected photographs are no longer available.",
    });
  });

  it("reuses the same idempotency key and request URL for duplicate submissions", async () => {
    const first = await createGuestPaymentRequestAction(validInput);
    const second = await createGuestPaymentRequestAction(validInput);

    expect(first).toEqual(second);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    expect(mocks.rpc.mock.calls[0][1].p_idempotency_key).toBe(idempotencyKey);
    expect(mocks.rpc.mock.calls[1][1].p_idempotency_key).toBe(idempotencyKey);
  });

  it.each([
    ["PHOTOS_UNAVAILABLE", "One or more selected photographs are no longer available."],
    ["PRICE_CHANGED", "A photograph's price changed. Review the current prices before paying."],
    ["EVENT_UNAVAILABLE", "This event is no longer available."],
    ["PAYEE_NOT_CONFIGURED", "The photographer has not configured a UPI ID for this event."],
    ["INVALID_PAYEE_DETAILS", "The photographer's payment details are invalid. Please contact them."],
    ["ACTIVE_REQUEST_EXISTS", "A payment request for this event is already active in this browser session."],
    ["RATE_LIMITED", "Too many payment requests were created recently. Please wait before trying again."],
  ])("surfaces the database validation result %s", async (message, expected) => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: "P0001", message },
    });

    await expect(createGuestPaymentRequestAction(validInput)).resolves.toEqual({
      error: expected,
      requote: message === "PRICE_CHANGED",
    });
  });

  it("returns only server-derived status and treats expiry as a backend result", async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        {
          ...paymentRequest,
          status: "EXPIRED",
          server_now: "2026-11-30T12:05:01.000Z",
        },
      ],
      error: null,
    });

    await expect(refreshGuestPaymentStatusAction(requestId)).resolves.toEqual({
      status: "EXPIRED",
      expiresAt: paymentRequest.expires_at,
      serverNow: "2026-11-30T12:05:01.000Z",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("get_guest_payment_request", {
      p_request_id: requestId,
      p_guest_session_id: sessionId,
    });
  });

  it("rejects client attempts to set payment status", async () => {
    await expect(
      refreshGuestPaymentStatusAction({
        requestId,
        status: "PAID",
      }),
    ).resolves.toEqual({ error: "Payment request not found." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
