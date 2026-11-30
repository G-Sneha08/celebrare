import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getPhotographerEvents, type PhotographerEvent } from "@/services/events";
import type { PaymentRequestStatus } from "@/types/database";

export type DemoPaymentRequest = {
  id: string;
  eventId: string;
  eventName: string;
  eventSlug: string;
  guestEmail: string;
  amountPaise: number;
  status: PaymentRequestStatus;
  createdAt: string;
  expiresAt: string;
};

export type DemoSourceTransaction = {
  id: string;
  transactionId: string;
  paymentRequestId: string;
  amountPaise: number;
  createdAt: string;
};

export type DemoDashboardData = {
  events: PhotographerEvent[];
  requests: DemoPaymentRequest[];
  sourceTransactions: DemoSourceTransaction[];
};

export async function getDemoDashboardData(
  photographerId: string,
): Promise<DemoDashboardData> {
  const supabase = await createClient();

  if (!supabase) {
    throw new Error("Supabase is not configured for the demo dashboard.");
  }

  const allEvents = await getPhotographerEvents(photographerId);
  const events = allEvents.filter(
    (event) =>
      event.slug.startsWith("demo-") &&
      event.name.startsWith("DEMO ONLY -"),
  );
  const demoEventsById = new Map(events.map((event) => [event.id, event]));
  const eventIds = events.map((event) => event.id);

  if (eventIds.length === 0) {
    return { events, requests: [], sourceTransactions: [] };
  }

  const requestResult = await supabase
    .from("payment_requests")
    .select(
      "id, event_id, guest_email, amount_paise, status, created_at, expires_at",
    )
    .eq("photographer_id", photographerId)
    .in("event_id", eventIds)
    .order("created_at", { ascending: false })
    .limit(50);

  if (requestResult.error) {
    throw new Error(`Could not load demo payment requests: ${requestResult.error.message}`);
  }

  const demoRequests = requestResult.data ?? [];
  const demoRequestIds = demoRequests.map((request) => request.id);
  const transactionResult = demoRequestIds.length > 0
    ? await supabase
        .from("bank_transactions")
        .select(
          "id, bank_transaction_id, payment_request_id, amount_paise, created_at",
        )
        .eq("photographer_id", photographerId)
        .eq("verification_status", "PAID")
        .like("bank_transaction_id", "DEMO-%")
        .in("payment_request_id", demoRequestIds)
        .order("created_at", { ascending: false })
        .limit(50)
    : { data: [], error: null };

  if (transactionResult.error) {
    throw new Error(`Could not load demo transactions: ${transactionResult.error.message}`);
  }

  return {
    events,
    requests: demoRequests.flatMap((request) => {
      const event = demoEventsById.get(request.event_id);

      return event
        ? [{
            id: request.id,
            eventId: request.event_id,
            eventName: event.name,
            eventSlug: event.slug,
            guestEmail: request.guest_email,
            amountPaise: request.amount_paise,
            status: request.status,
            createdAt: request.created_at,
            expiresAt: request.expires_at,
          }]
        : [];
    }),
    sourceTransactions: (transactionResult.data ?? []).flatMap((transaction) =>
      transaction.bank_transaction_id &&
      transaction.payment_request_id &&
      transaction.amount_paise !== null
        ? [{
            id: transaction.id,
            transactionId: transaction.bank_transaction_id,
            paymentRequestId: transaction.payment_request_id,
            amountPaise: transaction.amount_paise,
            createdAt: transaction.created_at,
          }]
        : [],
    ),
  };
}
