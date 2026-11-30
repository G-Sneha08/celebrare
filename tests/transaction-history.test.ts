import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  from: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import {
  describeEmailOutcome,
  describeTransactionOutcome,
  getPhotographerTransactionHistory,
} from "../src/services/transaction-history";

function queryBuilder(result: { data: unknown[]; error: null; count?: number }) {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    order: vi.fn(() => builder),
    range: vi.fn(() => Promise.resolve(result)),
    in: vi.fn(() => Promise.resolve(result)),
  };
  return builder;
}

describe("transaction history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses photographer-scoped reads and returns only sanitized email outcomes", async () => {
    const bankTransactions = queryBuilder({
      data: [{
        id: "bank-tx-1",
        photographer_id: "photographer-1",
        event_id: "event-1",
        payment_request_id: "request-1",
        bank_transaction_id: "bank-ref-1",
        reported_bank_transaction_id: null,
        amount_paise: 9000,
        transaction_reference: "payment-ref-1",
        transaction_at: "2026-12-01T10:00:00Z",
        email_received_at: "2026-12-01T10:01:00Z",
        verification_status: "PAID",
        created_at: "2026-12-01T10:01:00Z",
      }],
      error: null,
      count: 1,
    });
    const emailEvents = queryBuilder({
      data: [{
        id: "email-event-1",
        photographer_id: "photographer-1",
        sender_email: "bank@example.com",
        recipient_alias: "private-alias",
        received_at: "2026-12-01T10:01:00Z",
        outcome: "SENDER_REJECTED",
        created_at: "2026-12-01T10:01:00Z",
        raw_email: "must never be selected",
      }],
      error: null,
      count: 1,
    });
    const events = queryBuilder({
      data: [{ id: "event-1", name: "Wedding" }],
      error: null,
    });
    const requests = queryBuilder({
      data: [{ id: "request-1", guest_email: "guest@example.com" }],
      error: null,
    });

    mocks.from.mockImplementation((table: string) => {
      if (table === "bank_transactions") return bankTransactions;
      if (table === "email_events") return emailEvents;
      if (table === "events") return events;
      if (table === "payment_requests") return requests;
      throw new Error(`Unexpected table ${table}`);
    });
    mocks.createClient.mockResolvedValue({ from: mocks.from });

    const history = await getPhotographerTransactionHistory(
      "photographer-1",
      "Photographer",
    );

    expect(bankTransactions.eq).toHaveBeenCalledWith(
      "photographer_id",
      "photographer-1",
    );
    expect(emailEvents.eq).toHaveBeenCalledWith(
      "photographer_id",
      "photographer-1",
    );
    expect(events.eq).toHaveBeenCalledWith("photographer_id", "photographer-1");
    expect(requests.eq).toHaveBeenCalledWith(
      "photographer_id",
      "photographer-1",
    );
    expect(emailEvents.select).toHaveBeenCalledWith(
      "id, photographer_id, sender_email, recipient_alias, received_at, outcome, created_at",
      { count: "exact" },
    );
    expect(history.transactions[0]).toMatchObject({
      transactionId: "bank-ref-1",
      guestEmail: "guest@example.com",
      eventName: "Wedding",
      paymentStatus: "PAID",
      verificationOutcome: "Successful verification",
    });
    expect(history.emailEvents[0]).toMatchObject({
      outcome: "Rejected email",
      explanation: expect.stringContaining("allowlist"),
    });
    expect(history.emailEvents[0]).not.toHaveProperty("raw_email");
  });

  it("explains duplicate, late, and review outcomes without raw email details", () => {
    expect(describeTransactionOutcome("DUPLICATE").label).toBe(
      "Duplicate transaction",
    );
    expect(describeTransactionOutcome("LATE_PAYMENT").label).toBe("Late payment");
    expect(describeTransactionOutcome("NEEDS_REVIEW").label).toBe(
      "Needs manual review",
    );
    expect(describeEmailOutcome("AUTH_FAILED").label).toBe("Rejected email");
  });
});
