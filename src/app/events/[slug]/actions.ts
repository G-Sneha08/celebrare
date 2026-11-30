"use server";

import { calculateCheckoutAmount } from "@/lib/checkout";
import { getPaymentRequestErrorMessage } from "@/lib/payments/payment-errors";
import {
  getGuestSessionId,
  getOrCreateGuestSessionId,
} from "@/lib/payments/guest-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerEnvironment } from "@/lib/server-env";
import {
  guestCheckoutSchema,
  guestPaymentRequestSchema,
  guestPaymentStatusRequestSchema,
} from "@/lib/validations/checkout";
import type { PaymentRequestStatus } from "@/types/database";

export type GuestCheckoutSummary = {
  eventName: string;
  guestEmail: string;
  items: Array<{ photoId: string; pricePaise: number }>;
  totalPaise: number;
};

export type GuestCheckoutResult =
  | { error: string }
  | { checkout: GuestCheckoutSummary };

export type GuestPaymentRequestResult =
  | { error: string; requote?: boolean }
  | { paymentUrl: string };

export type GuestPaymentStatusResult =
  | { error: string }
  | {
      status: PaymentRequestStatus;
      expiresAt: string;
      serverNow: string;
    };

export async function prepareGuestCheckoutAction(
  input: unknown,
): Promise<GuestCheckoutResult> {
  const validation = guestCheckoutSchema.safeParse(input);

  if (!validation.success) {
    return {
      error:
        validation.error.issues[0]?.message ??
        "Check the selected photographs and email address.",
    };
  }

  const environment = getServerEnvironment();

  if (!environment.SUPABASE_URL || !environment.SUPABASE_SECRET_KEY) {
    return { error: "Checkout is temporarily unavailable. Please try again later." };
  }

  const supabase = createAdminClient();
  const { data: galleryRows, error: galleryError } = await supabase.rpc(
    "get_public_event_gallery",
    { p_slug: validation.data.eventSlug },
  );

  if (galleryError) {
    console.error("Checkout event validation failed.", { code: galleryError.code });
    return { error: "We could not verify this event. Please try again." };
  }

  const event = galleryRows?.[0];

  if (!event || !event.event_is_active) {
    return { error: "This event is no longer available." };
  }

  // The restricted RPC returns only owner-matched, visible photos for active events.
  const selectedIds = new Set(validation.data.photoIds);
  const selectedPhotos = galleryRows.flatMap((row) =>
    row.event_id === event.event_id &&
    row.photo_id &&
    selectedIds.has(row.photo_id) &&
    row.photo_price_paise !== null
      ? [{ id: row.photo_id, price_paise: row.photo_price_paise }]
      : [],
  );

  if (selectedPhotos.length !== selectedIds.size) {
    return {
      error: "One or more selected photographs are no longer available.",
    };
  }

  const amount = calculateCheckoutAmount(
    selectedPhotos,
    validation.data.photoIds,
  );

  if (!amount) {
    return {
      error: "The selected photographs exceed the supported checkout amount.",
    };
  }

  return {
    checkout: {
      eventName: event.event_name,
      guestEmail: validation.data.guestEmail,
      items: amount.items,
      totalPaise: amount.totalPaise,
    },
  };
}

export async function createGuestPaymentRequestAction(
  input: unknown,
): Promise<GuestPaymentRequestResult> {
  const validation = guestPaymentRequestSchema.safeParse(input);

  if (!validation.success) {
    return {
      error:
        validation.error.issues[0]?.message ??
        "Review your email and selected photographs.",
    };
  }

  const environment = getServerEnvironment();

  if (!environment.SUPABASE_URL || !environment.SUPABASE_SECRET_KEY) {
    return {
      error: "Payment requests are temporarily unavailable. Please try again later.",
    };
  }

  const guestSessionId = await getOrCreateGuestSessionId();
  const supabase = createAdminClient();
  const { data: requests, error } = await supabase.rpc(
    "create_guest_payment_request",
    {
      p_event_slug: validation.data.eventSlug,
      p_photo_ids: validation.data.photoIds,
      p_guest_email: validation.data.guestEmail,
      p_guest_session_id: guestSessionId,
      p_idempotency_key: validation.data.idempotencyKey,
      p_expected_prices: validation.data.quotedItems.map((item) => ({
        photo_id: item.photoId,
        price_paise: item.pricePaise,
      })),
    },
  );

  if (error) {
    console.error("Guest payment request creation failed.", {
      code: error.code,
      message: error.message,
    });

    return {
      error: getPaymentRequestErrorMessage(error.message),
      requote: error.message === "PRICE_CHANGED",
    };
  }

  const request = requests?.[0];

  if (!request) {
    console.error("Payment request RPC returned no request.");
    return {
      error: "We could not create the payment request. Please try again.",
    };
  }

  return {
    paymentUrl: `/events/${request.event_slug}/payment/${request.request_id}`,
  };
}

export async function refreshGuestPaymentStatusAction(
  input: unknown,
): Promise<GuestPaymentStatusResult> {
  const validation = guestPaymentStatusRequestSchema.safeParse(input);

  if (!validation.success) {
    return { error: "Payment request not found." };
  }

  const guestSessionId = await getGuestSessionId();

  if (!guestSessionId) {
    return { error: "Payment request not found." };
  }

  const environment = getServerEnvironment();

  if (!environment.SUPABASE_URL || !environment.SUPABASE_SECRET_KEY) {
    return { error: "Payment status is temporarily unavailable." };
  }

  const supabase = createAdminClient();
  const { data: requests, error } = await supabase.rpc(
    "get_guest_payment_request",
    {
      p_request_id: validation.data,
      p_guest_session_id: guestSessionId,
    },
  );

  if (error) {
    console.error("Guest payment status refresh failed.", {
      code: error.code,
    });
    return { error: "Payment status could not be refreshed. Please try again." };
  }

  const request = requests?.[0];

  if (!request) {
    return { error: "Payment request not found." };
  }

  return {
    status: request.status,
    expiresAt: request.expires_at,
    serverNow: request.server_now,
  };
}
