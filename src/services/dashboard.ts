import "server-only";

import { createClient } from "@/lib/supabase/server";

const paymentStatuses = [
  "PAID",
  "PENDING",
  "EXPIRED",
  "REJECTED",
  "DUPLICATE",
  "LATE_PAYMENT",
  "NEEDS_REVIEW",
] as const;

export type PaymentStatus = (typeof paymentStatuses)[number];

export type DashboardTransaction = {
  id: string;
  transactionId: string | null;
  amountPaise: number | null;
  reference: string | null;
  transactionAt: string | null;
  createdAt: string;
  status: PaymentStatus;
  eventName: string | null;
};

export type DashboardData = {
  eventCount: number;
  photoCount: number;
  paymentRequestCount: number;
  paymentStatusCounts: Record<PaymentStatus, number>;
  recentTransactions: DashboardTransaction[];
};

async function getCount(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  table: "events" | "photos" | "payment_requests",
  photographerId: string,
  status?: PaymentStatus,
) {
  const result =
    table === "payment_requests" && status
      ? await supabase
          .from("payment_requests")
          .select("id", { count: "exact", head: true })
          .eq("photographer_id", photographerId)
          .eq("status", status)
      : await supabase
          .from(table)
          .select("id", { count: "exact", head: true })
          .eq("photographer_id", photographerId);

  if (result.error) {
    throw new Error(
      `Could not load dashboard ${table} count: ${result.error.message}`,
    );
  }

  return result.count ?? 0;
}

export async function getDashboardData(
  photographerId: string,
): Promise<DashboardData> {
  const supabase = await createClient();

  if (!supabase) {
    throw new Error("Supabase is not configured for dashboard data.");
  }

  const [
    eventCount,
    photoCount,
    paymentRequestCount,
    ...statusCounts
  ] = await Promise.all([
    getCount(supabase, "events", photographerId),
    getCount(supabase, "photos", photographerId),
    getCount(supabase, "payment_requests", photographerId),
    ...paymentStatuses.map((status) =>
      getCount(supabase, "payment_requests", photographerId, status),
    ),
  ]);

  const paymentStatusCounts = Object.fromEntries(
    paymentStatuses.map((status, index) => [status, statusCounts[index] ?? 0]),
  ) as Record<PaymentStatus, number>;

  const { data: transactions, error: transactionsError } = await supabase
    .from("bank_transactions")
    .select(
      "id, event_id, bank_transaction_id, amount_paise, transaction_reference, transaction_at, created_at, verification_status",
    )
    .eq("photographer_id", photographerId)
    .order("created_at", { ascending: false })
    .limit(6);

  if (transactionsError) {
    throw new Error(
      `Could not load recent transactions: ${transactionsError.message}`,
    );
  }

  const eventIds = [
    ...new Set(
      (transactions ?? [])
        .map((transaction) => transaction.event_id)
        .filter((eventId): eventId is string => eventId !== null),
    ),
  ];

  const eventNames = new Map<string, string>();

  if (eventIds.length > 0) {
    const { data: events, error: eventsError } = await supabase
      .from("events")
      .select("id, name")
      .eq("photographer_id", photographerId)
      .in("id", eventIds);

    if (eventsError) {
      throw new Error(`Could not load transaction event names: ${eventsError.message}`);
    }

    for (const event of events ?? []) {
      eventNames.set(event.id, event.name);
    }
  }

  return {
    eventCount,
    photoCount,
    paymentRequestCount,
    paymentStatusCounts,
    recentTransactions: (transactions ?? []).map((transaction) => ({
      id: transaction.id,
      transactionId: transaction.bank_transaction_id,
      amountPaise: transaction.amount_paise,
      reference: transaction.transaction_reference,
      transactionAt: transaction.transaction_at,
      createdAt: transaction.created_at,
      status: transaction.verification_status,
      eventName: transaction.event_id
        ? eventNames.get(transaction.event_id) ?? null
        : null,
    })),
  };
}
