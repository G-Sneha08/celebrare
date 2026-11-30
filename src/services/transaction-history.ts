import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { PaymentRequestStatus } from "@/types/database";

export const TRANSACTION_HISTORY_PAGE_SIZE = 25;

export type TransactionHistoryEntry = {
  id: string;
  createdAt: string;
  type: "bank_transaction";
  transactionId: string | null;
  amountPaise: number | null;
  photographerName: string;
  eventName: string | null;
  guestEmail: string | null;
  transactionReference: string | null;
  transactionAt: string | null;
  emailReceivedAt: string | null;
  verificationOutcome: string;
  explanation: string;
  paymentStatus: PaymentRequestStatus;
};

export type EmailVerificationEntry = {
  id: string;
  createdAt: string;
  type: "email_event";
  senderEmail: string | null;
  recipientAlias: string | null;
  emailReceivedAt: string;
  outcome: string;
  explanation: string;
  statusClass: "paid" | "pending" | "rejected" | "needs_review";
};

export type TransactionHistoryPage = {
  transactions: TransactionHistoryEntry[];
  emailEvents: EmailVerificationEntry[];
  page: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

const transactionOutcomeCopy: Record<
  PaymentRequestStatus,
  { label: string; explanation: string }
> = {
  PAID: {
    label: "Successful verification",
    explanation: "Trusted bank evidence matched the payment request.",
  },
  PENDING: {
    label: "Pending",
    explanation: "No payment has been verified for this request yet.",
  },
  EXPIRED: {
    label: "Expired",
    explanation: "The request expired without a confirmed on-time payment.",
  },
  REJECTED: {
    label: "Rejected",
    explanation: "The notification did not satisfy the required verification checks.",
  },
  DUPLICATE: {
    label: "Duplicate transaction",
    explanation: "This bank transaction ID has already been used.",
  },
  LATE_PAYMENT: {
    label: "Late payment",
    explanation: "The trusted transaction timestamp was after the request expiry.",
  },
  NEEDS_REVIEW: {
    label: "Needs manual review",
    explanation: "The available evidence was insufficient or ambiguous to match safely.",
  },
};

const emailOutcomeCopy: Record<
  string,
  {
    label: string;
    explanation: string;
    statusClass: EmailVerificationEntry["statusClass"];
  }
> = {
  RECEIVED: {
    label: "Received",
    explanation: "The notification was received and is awaiting processing.",
    statusClass: "pending",
  },
  AUTH_FAILED: {
    label: "Rejected email",
    explanation: "Cloudflare SPF, DKIM, and DMARC authentication did not all pass.",
    statusClass: "rejected",
  },
  SENDER_REJECTED: {
    label: "Rejected email",
    explanation: "The sender is not in the photographer’s configured sender allowlist.",
    statusClass: "rejected",
  },
  NEEDS_REVIEW: {
    label: "Needs manual review",
    explanation: "The notification could not be safely matched automatically.",
    statusClass: "needs_review",
  },
  MATCHED: {
    label: "Matched",
    explanation: "The notification was matched to a payment request for processing.",
    statusClass: "paid",
  },
  PROCESSED: {
    label: "Processed",
    explanation:
      "The notification was processed; payment results appear in bank transaction records when matched.",
    statusClass: "paid",
  },
};

export function describeTransactionOutcome(status: PaymentRequestStatus) {
  return transactionOutcomeCopy[status];
}

export function describeEmailOutcome(outcome: string) {
  return (
    emailOutcomeCopy[outcome] ?? {
      label: "Needs manual review",
      explanation: "The recorded notification outcome is not recognized.",
      statusClass: "needs_review",
    }
  );
}

export async function getPhotographerTransactionHistory(
  photographerId: string,
  photographerName: string,
  requestedPage = 1,
): Promise<TransactionHistoryPage> {
  const supabase = await createClient();

  if (!supabase) {
    throw new Error("Supabase is not configured for transaction history.");
  }

  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, 100_000)
      : 1;
  const from = (page - 1) * TRANSACTION_HISTORY_PAGE_SIZE;
  const to = from + TRANSACTION_HISTORY_PAGE_SIZE - 1;

  const [transactionResult, emailEventResult] = await Promise.all([
    supabase
      .from("bank_transactions")
      .select(
        "id, photographer_id, event_id, payment_request_id, bank_transaction_id, reported_bank_transaction_id, amount_paise, transaction_reference, transaction_at, email_received_at, verification_status, created_at",
        { count: "exact" },
      )
      .eq("photographer_id", photographerId)
      .order("created_at", { ascending: false })
      .range(from, to),
    supabase
      .from("email_events")
      .select(
        "id, photographer_id, sender_email, recipient_alias, received_at, outcome, created_at",
        { count: "exact" },
      )
      .eq("photographer_id", photographerId)
      .order("received_at", { ascending: false })
      .range(from, to),
  ]);

  if (transactionResult.error) {
    throw new Error(
      `Could not load transaction history: ${transactionResult.error.message}`,
    );
  }

  if (emailEventResult.error) {
    throw new Error(
      `Could not load email verification history: ${emailEventResult.error.message}`,
    );
  }

  const transactions = transactionResult.data ?? [];
  const eventIds = [
    ...new Set(
      transactions
        .map((transaction) => transaction.event_id)
        .filter((eventId): eventId is string => eventId !== null),
    ),
  ];
  const paymentRequestIds = [
    ...new Set(
      transactions
        .map((transaction) => transaction.payment_request_id)
        .filter((requestId): requestId is string => requestId !== null),
    ),
  ];

  const [eventResult, paymentRequestResult] = await Promise.all([
    eventIds.length > 0
      ? supabase
          .from("events")
          .select("id, name")
          .eq("photographer_id", photographerId)
          .in("id", eventIds)
      : Promise.resolve({ data: [], error: null }),
    paymentRequestIds.length > 0
      ? supabase
          .from("payment_requests")
          .select("id, guest_email")
          .eq("photographer_id", photographerId)
          .in("id", paymentRequestIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (eventResult.error) {
    throw new Error(`Could not load transaction event names: ${eventResult.error.message}`);
  }

  if (paymentRequestResult.error) {
    throw new Error(`Could not load transaction guest details: ${paymentRequestResult.error.message}`);
  }

  const eventNames = new Map(
    (eventResult.data ?? []).map((event) => [event.id, event.name]),
  );
  const guestEmails = new Map(
    (paymentRequestResult.data ?? []).map((request) => [
      request.id,
      request.guest_email,
    ]),
  );

  return {
    transactions: transactions.map((transaction) => {
      const outcome = describeTransactionOutcome(transaction.verification_status);

      return {
        id: transaction.id,
        createdAt: transaction.created_at,
        type: "bank_transaction",
        transactionId:
          transaction.bank_transaction_id ??
          transaction.reported_bank_transaction_id,
        amountPaise: transaction.amount_paise,
        photographerName,
        eventName: transaction.event_id
          ? eventNames.get(transaction.event_id) ?? null
          : null,
        guestEmail: transaction.payment_request_id
          ? guestEmails.get(transaction.payment_request_id) ?? null
          : null,
        transactionReference: transaction.transaction_reference,
        transactionAt: transaction.transaction_at,
        emailReceivedAt: transaction.email_received_at,
        verificationOutcome: outcome.label,
        explanation: outcome.explanation,
        paymentStatus: transaction.verification_status,
      };
    }),
    emailEvents: (emailEventResult.data ?? []).map((emailEvent) => {
      const outcome = describeEmailOutcome(emailEvent.outcome);
      return {
        id: emailEvent.id,
        createdAt: emailEvent.created_at,
        type: "email_event",
        senderEmail: emailEvent.sender_email,
        recipientAlias: emailEvent.recipient_alias,
        emailReceivedAt: emailEvent.received_at,
        outcome: outcome.label,
        explanation: outcome.explanation,
        statusClass: outcome.statusClass,
      };
    }),
    page,
    hasPreviousPage: page > 1,
    hasNextPage:
      (transactionResult.count ?? 0) > to + 1 ||
      (emailEventResult.count ?? 0) > to + 1,
  };
}
