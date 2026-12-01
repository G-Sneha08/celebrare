import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentPhotographer: vi.fn(),
  getServerEnvironment: vi.fn(),
  createClient: vi.fn(),
  submitDemoBankNotification: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));
vi.mock("@/lib/auth/photographer", () => ({
  getCurrentPhotographer: mocks.getCurrentPhotographer,
}));
vi.mock("@/lib/server-env", () => ({
  getServerEnvironment: mocks.getServerEnvironment,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));
vi.mock("@/lib/bank-email/demo-simulator", () => ({
  submitDemoBankNotification: mocks.submitDemoBankNotification,
}));

import { runDemoScenarioAction } from "@/app/dashboard/demo/actions";

const requestId = "34de6f8e-a3bb-4bfc-a0d7-904a4682fd35";
const sourceRecordId = "7f2a1886-2a3d-4c41-a7cc-b32631b32c0a";
const sourceRequestId = "957836bc-1df9-4efb-85a8-e8cf0320c963";
const photographerId = "bda69e6e-c593-4933-b86d-5262c8235f81";
const alias = "0123456789abcdef0123456789abcdef";

afterEach(() => {
  vi.unstubAllEnvs();
});

const targetRequest = {
  id: requestId,
  photographer_id: photographerId,
  event_id: "event-demo-1",
  guest_email: "second-guest@example.test",
  payee_upi_id: "demo1@upi",
  amount_paise: 9000,
  payment_reference: "PAYMENT-REFERENCE-2",
  status: "PENDING",
  created_at: new Date(Date.now() - 60_000).toISOString(),
  expires_at: new Date(Date.now() + 240_000).toISOString(),
};

const sourceTransaction = {
  id: sourceRecordId,
  payment_request_id: sourceRequestId,
  bank_transaction_id: "DEMO-ORIGINAL-TRANSACTION",
  amount_paise: 12000,
  credited_upi_id: "demo1@upi",
  payer_upi_id: "demo-guest@upi",
  transaction_reference: "PAYMENT-REFERENCE-1",
  transaction_at: new Date(Date.now() - 30_000).toISOString(),
  transaction_timestamp_trustworthy: true,
  verification_status: "PAID",
};

function makeFormData(scenario: string, sourceId = "") {
  const formData = new FormData();
  formData.set("requestId", requestId);
  formData.set("scenario", scenario);
  formData.set("sourceTransactionRecordId", sourceId);
  return formData;
}

function createSupabaseMock(responses: Record<string, unknown[]>) {
  const tableReadCount = new Map<string, number>();
  const queryCalls: Array<{
    table: string;
    filters: Array<[string, unknown, unknown?]>;
  }> = [];
  const from = vi.fn((table: string) => {
    const queryCall = { table, filters: [] as Array<[string, unknown, unknown?]> };
    queryCalls.push(queryCall);
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn((...args: [string, unknown]) => {
        queryCall.filters.push(args);
        return builder;
      }),
      maybeSingle: vi.fn(() => {
        const index = tableReadCount.get(table) ?? 0;
        tableReadCount.set(table, index + 1);
        const tableResponses = responses[table] ?? [];
        return Promise.resolve(
          tableResponses[index] ?? { data: null, error: null },
        );
      }),
    };
    return builder;
  });

  return {
    client: { from },
    from,
    queryCalls,
  };
}

describe("development-only demo scenarios", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV", "development");
    mocks.getCurrentPhotographer.mockResolvedValue({
      id: photographerId,
      incomingEmailAlias: alias,
    });
    mocks.getServerEnvironment.mockReturnValue({
      DEMO_MODE: "true",
      DEMO_SIMULATOR_SECRET: "server-only-demo-secret-that-is-long-enough",
      BANK_EMAIL_DOMAIN: "demo.invalid",
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SECRET_KEY: "server-only-supabase-secret",
    });
    mocks.submitDemoBankNotification.mockResolvedValue({
      success: true,
      outcome: "MATCHED",
      transactionStatus: "PAID",
    });
  });

  async function runScenario(
    scenario: string,
    extraResponses: Record<string, unknown[]> = {},
    sourceId = "",
  ) {
    const supabase = createSupabaseMock({
      payment_requests: [{ data: targetRequest, error: null }],
      events: [{
        data: {
          id: targetRequest.event_id,
          slug: "demo-one-gallery-one",
          name: "DEMO ONLY - Gallery One",
        },
        error: null,
      }],
      ...extraResponses,
    });
    mocks.createClient.mockResolvedValue(supabase.client);

    const result = await runDemoScenarioAction(
      {},
      makeFormData(scenario, sourceId),
    );
    return { result, supabase };
  }

  it("creates a server-generated trusted success event from the request snapshot", async () => {
    const { result } = await runScenario("SUCCESSFUL_PAYMENT");

    expect(result.success).toMatch(/DEMO SUCCESS/);
    expect(mocks.submitDemoBankNotification).toHaveBeenCalledOnce();
    const payload = mocks.submitDemoBankNotification.mock.calls[0][0];
    expect(payload).toMatchObject({
      recipientAddress: `${alias}@demo.invalid`,
      senderEmail: "demo-bank@demo.invalid",
      transaction: {
        amountPaise: 9000,
        creditedUpiId: "demo1@upi",
        payerUpiId: "demo-guest@upi",
        paymentReference: "PAYMENT-REFERENCE-2",
        timestampTrustworthy: true,
      },
    });
    expect(payload.transaction.transactionId).toMatch(/^DEMO-/);
    expect(new Date(payload.transaction.transactionAt).getTime()).toBeLessThan(
      new Date(targetRequest.expires_at).getTime(),
    );
    expect(payload).not.toHaveProperty("authentication");
    expect(payload).not.toHaveProperty("status");
  });

  it("uses the second photographer's own alias and payee snapshot", async () => {
    const secondPhotographerId = "fac8c37e-5e34-4f5c-bdd0-e3992af39ab2";
    const secondRequest = {
      ...targetRequest,
      photographer_id: secondPhotographerId,
      event_id: "event-demo-2",
      payee_upi_id: "demo2@upi",
    };
    const supabase = createSupabaseMock({
      payment_requests: [{ data: secondRequest, error: null }],
      events: [{
        data: {
          id: secondRequest.event_id,
          slug: "demo-two-gallery-one",
          name: "DEMO ONLY - Gallery One",
        },
        error: null,
      }],
    });
    mocks.getCurrentPhotographer.mockResolvedValue({
      id: secondPhotographerId,
      incomingEmailAlias: "fedcba9876543210fedcba9876543210",
    });
    mocks.createClient.mockResolvedValue(supabase.client);

    const result = await runDemoScenarioAction(
      {},
      makeFormData("SUCCESSFUL_PAYMENT"),
    );
    const payload = mocks.submitDemoBankNotification.mock.calls[0][0];

    expect(result.success).toMatch(/DEMO SUCCESS/);
    expect(payload.recipientAddress).toBe(
      "fedcba9876543210fedcba9876543210@demo.invalid",
    );
    expect(payload.transaction.creditedUpiId).toBe("demo2@upi");
  });

  it("uses a server-generated unapproved sender for the rejected-email scenario", async () => {
    mocks.submitDemoBankNotification.mockResolvedValue({
      success: true,
      outcome: "SENDER_REJECTED",
      transactionStatus: null,
    });

    const { result, supabase } = await runScenario("UNTRUSTED_EMAIL");
    const payload = mocks.submitDemoBankNotification.mock.calls[0][0];

    expect(result.success).toMatch(/DEMO REJECTED/);
    expect(payload.senderEmail).toBe("unapproved-bank@demo.invalid");
    expect(payload.transaction.timestampTrustworthy).toBe(true);
    expect(supabase.queryCalls.map(({ table }) => table)).toEqual([
      "payment_requests",
      "events",
    ]);
  });

  it("creates a trusted late-payment notification for an expired request", async () => {
    mocks.submitDemoBankNotification.mockResolvedValue({
      success: true,
      outcome: "PROCESSED",
      transactionStatus: "LATE_PAYMENT",
    });

    const expiredRequest = {
      ...targetRequest,
      status: "EXPIRED",
      created_at: new Date(Date.now() - 300_000).toISOString(),
      expires_at: new Date(Date.now() - 10_000).toISOString(),
    };
    const { result } = await runScenario("LATE_PAYMENT", {
      payment_requests: [{ data: expiredRequest, error: null }],
    });
    const payload = mocks.submitDemoBankNotification.mock.calls[0][0];

    expect(result.success).toMatch(/DEMO LATE PAYMENT/);
    expect(payload.transaction.transactionAt).toBe(
      new Date(
        new Date(expiredRequest.expires_at).getTime() + 1_000,
      ).toISOString(),
    );
    expect(payload.transaction.timestampTrustworthy).toBe(true);
  });

  it("reuses a verified DEMO transaction ID for another guest and never retargets it", async () => {
    mocks.submitDemoBankNotification.mockResolvedValue({
      success: true,
      outcome: "PROCESSED",
      transactionStatus: "DUPLICATE",
    });
    const { result } = await runScenario(
      "DUPLICATE_TRANSACTION",
      {
        events: [
          {
            data: {
              id: targetRequest.event_id,
              slug: "demo-one-gallery-one",
              name: "DEMO ONLY - Gallery One",
            },
            error: null,
          },
          {
            data: {
              id: "source-event-id",
              slug: "demo-one-gallery-two",
              name: "DEMO ONLY - Gallery Two",
            },
            error: null,
          },
        ],
        bank_transactions: [{ data: sourceTransaction, error: null }],
        payment_requests: [
          { data: targetRequest, error: null },
          { data: { id: sourceRequestId, guest_email: "first-guest@example.test" }, error: null },
        ],
      },
      sourceRecordId,
    );
    const payload = mocks.submitDemoBankNotification.mock.calls[0][0];

    expect(result.success).toMatch(/DEMO DUPLICATE/);
    expect(payload.transaction.transactionId).toBe(
      sourceTransaction.bank_transaction_id,
    );
    expect(payload.transaction.paymentReference).toBe(
      sourceTransaction.transaction_reference,
    );
    expect(payload.recipientAddress).toBe(`${alias}@demo.invalid`);
  });

  it("rejects requests owned by another photographer before simulating", async () => {
    const supabase = createSupabaseMock({
      payment_requests: [{ data: null, error: null }],
    });
    mocks.createClient.mockResolvedValue(supabase.client);

    const result = await runDemoScenarioAction(
      {},
      makeFormData("SUCCESSFUL_PAYMENT"),
    );

    expect(result.error).toBe("Payment request not found.");
    expect(supabase.queryCalls[0]?.filters).toContainEqual([
      "photographer_id",
      photographerId,
    ]);
    expect(mocks.submitDemoBankNotification).not.toHaveBeenCalled();
  });

  it("refreshes the demo request list when the selected request is no longer eligible", async () => {
    const paidRequest = { ...targetRequest, status: "PAID" };
    const { result } = await runScenario("UNTRUSTED_EMAIL", {
      payment_requests: [{ data: paidRequest, error: null }],
    });

    expect(result.error).toMatch(/pending or expired/i);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard/demo");
    expect(mocks.submitDemoBankNotification).not.toHaveBeenCalled();
  });

  it("refuses to invoke the simulator when demo mode is off", async () => {
    mocks.getServerEnvironment.mockReturnValue({
      DEMO_MODE: "false",
    });

    const result = await runScenario("SUCCESSFUL_PAYMENT");

    expect(result.result.error).toMatch(/disabled outside development/i);
    expect(mocks.submitDemoBankNotification).not.toHaveBeenCalled();
  });

  it("refuses to invoke the action in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const result = await runScenario("SUCCESSFUL_PAYMENT");

    expect(result.result.error).toMatch(/disabled outside development/i);
    expect(mocks.submitDemoBankNotification).not.toHaveBeenCalled();
  });

  it.each([undefined, "short"])(
    "refuses to invoke the action with a missing or invalid simulator secret (%s)",
    async (secret) => {
      mocks.getServerEnvironment.mockReturnValue({
        DEMO_MODE: "true",
        DEMO_SIMULATOR_SECRET: secret,
        BANK_EMAIL_DOMAIN: "demo.invalid",
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_SECRET_KEY: "server-only-supabase-secret",
      });

      const result = await runScenario("SUCCESSFUL_PAYMENT");

      expect(result.result.error).toMatch(/configure the development demo simulator/i);
      expect(mocks.createClient).not.toHaveBeenCalled();
      expect(mocks.submitDemoBankNotification).not.toHaveBeenCalled();
    },
  );

  it("rejects a source transaction owned by another photographer", async () => {
    const supabase = createSupabaseMock({
      payment_requests: [{ data: targetRequest, error: null }],
      events: [{
        data: {
          id: targetRequest.event_id,
          slug: "demo-one-gallery-one",
          name: "DEMO ONLY - Gallery One",
        },
        error: null,
      }],
      bank_transactions: [{ data: null, error: null }],
    });
    mocks.createClient.mockResolvedValue(supabase.client);

    const result = await runDemoScenarioAction(
      {},
      makeFormData("DUPLICATE_TRANSACTION", sourceRecordId),
    );

    expect(result.error).toMatch(/successful DEMO transaction owned by you/i);
    expect(supabase.queryCalls[2]?.filters).toContainEqual([
      "photographer_id",
      photographerId,
    ]);
    expect(mocks.submitDemoBankNotification).not.toHaveBeenCalled();
  });
});
