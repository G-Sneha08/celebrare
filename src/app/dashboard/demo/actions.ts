"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { submitDemoBankNotification } from "@/lib/bank-email/demo-simulator";
import { createClient } from "@/lib/supabase/server";
import { getServerEnvironment } from "@/lib/server-env";

export type DemoActionState = {
  error?: string;
  success?: string;
};

const demoScenarioSchema = z.object({
  requestId: z.string().uuid(),
  scenario: z.enum([
    "SUCCESSFUL_PAYMENT",
    "UNTRUSTED_EMAIL",
    "DUPLICATE_TRANSACTION",
    "LATE_PAYMENT",
  ]),
  sourceTransactionRecordId: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().uuid().optional(),
  ),
});

const demoBankSender = "demo-bank@demo.invalid";
const untrustedDemoBankSender = "unapproved-bank@demo.invalid";

export async function runDemoScenarioAction(
  _previousState: DemoActionState,
  formData: FormData,
): Promise<DemoActionState> {
  const validation = demoScenarioSchema.safeParse({
    requestId: formData.get("requestId"),
    scenario: formData.get("scenario"),
    sourceTransactionRecordId: formData.get("sourceTransactionRecordId"),
  });

  if (!validation.success) {
    return { error: "Select a valid demo scenario and payment request." };
  }

  const photographer = await getCurrentPhotographer();
  if (!photographer) {
    return { error: "Sign in as a photographer to run a demo scenario." };
  }

  const environment = getServerEnvironment();
  if (
    process.env.NODE_ENV !== "development" ||
    environment.DEMO_MODE !== "true"
  ) {
    return { error: "The demo simulator is disabled outside development mode." };
  }

  if (
    !environment.DEMO_SIMULATOR_SECRET ||
    environment.DEMO_SIMULATOR_SECRET.length < 32 ||
    !environment.BANK_EMAIL_DOMAIN ||
    !environment.BANK_EMAIL_DOMAIN.endsWith(".invalid") ||
    !environment.SUPABASE_URL ||
    !environment.SUPABASE_SECRET_KEY
  ) {
    return {
      error: "Configure the development demo simulator before running scenarios.",
    };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { error: "Supabase is not configured for demo scenarios." };
  }

  const { data: request, error: requestError } = await supabase
    .from("payment_requests")
    .select(
      "id, photographer_id, event_id, guest_email, payee_upi_id, amount_paise, payment_reference, status, created_at, expires_at",
    )
    .eq("id", validation.data.requestId)
    .eq("photographer_id", photographer.id)
    .maybeSingle();

  if (requestError) {
    console.error("Could not verify the demo payment request.", {
      code: requestError.code,
    });
    return { error: "We could not verify this payment request." };
  }

  if (!request) {
    return { error: "Payment request not found." };
  }

  const { data: event, error: eventError } = await supabase
    .from("events")
    .select("id, slug, name")
    .eq("id", request.event_id)
    .eq("photographer_id", photographer.id)
    .maybeSingle();

  if (eventError) {
    console.error("Could not verify the demo event.", { code: eventError.code });
    return { error: "We could not verify the event for this request." };
  }

  if (
    !event ||
    !event.slug.startsWith("demo-") ||
    !event.name.startsWith("DEMO ONLY -")
  ) {
    return { error: "The simulator only accepts requests from seeded DEMO events." };
  }

  if (!["PENDING", "EXPIRED"].includes(request.status)) {
    revalidatePath("/dashboard/demo");
    return {
      error: "Choose a pending or expired request for this demo scenario.",
    };
  }

  if (!request.payee_upi_id) {
    return { error: "This request has no photographer payee snapshot." };
  }

  let transactionId = `DEMO-${randomUUID().toUpperCase()}`;
  let amountPaise = request.amount_paise;
  let creditedUpiId = request.payee_upi_id;
  let payerUpiId = "demo-guest@upi";
  let paymentReference: string | null = request.payment_reference;
  let transactionAt = new Date(
    Math.min(
      Date.now(),
      new Date(request.expires_at).getTime() - 1_000,
    ),
  ).toISOString();
  let senderEmail = demoBankSender;

  if (validation.data.scenario === "LATE_PAYMENT") {
    transactionAt = new Date(
      new Date(request.expires_at).getTime() + 1_000,
    ).toISOString();
  }

  if (validation.data.scenario === "UNTRUSTED_EMAIL") {
    senderEmail = untrustedDemoBankSender;
  }

  if (validation.data.scenario === "DUPLICATE_TRANSACTION") {
    const sourceRecordId = validation.data.sourceTransactionRecordId;
    if (!sourceRecordId) {
      return {
        error: "Select an earlier successful DEMO transaction to duplicate.",
      };
    }

    const { data: source, error: sourceError } = await supabase
      .from("bank_transactions")
      .select(
        "id, payment_request_id, bank_transaction_id, amount_paise, credited_upi_id, payer_upi_id, transaction_reference, transaction_at, transaction_timestamp_trustworthy, verification_status",
      )
      .eq("id", sourceRecordId)
      .eq("photographer_id", photographer.id)
      .maybeSingle();

    if (sourceError) {
      console.error("Could not verify the source demo transaction.", {
        code: sourceError.code,
      });
      return { error: "We could not verify the source DEMO transaction." };
    }

    if (
      !source ||
      source.verification_status !== "PAID" ||
      !source.bank_transaction_id?.startsWith("DEMO-") ||
      !source.payment_request_id ||
      source.payment_request_id === request.id ||
      source.amount_paise === null ||
      !source.credited_upi_id ||
      !source.transaction_at ||
      !source.transaction_timestamp_trustworthy
    ) {
      return {
        error: "Choose a different successful DEMO transaction owned by you.",
      };
    }

    const { data: sourceRequest, error: sourceRequestError } = await supabase
      .from("payment_requests")
      .select("id, guest_email, event_id")
      .eq("id", source.payment_request_id)
      .eq("photographer_id", photographer.id)
      .maybeSingle();

    if (sourceRequestError) {
      console.error("Could not verify the source demo guest.", {
        code: sourceRequestError.code,
      });
      return { error: "We could not verify the source DEMO guest." };
    }

    if (!sourceRequest) {
      return {
        error: "Choose a successful DEMO transaction from a different guest.",
      };
    }

    const { data: sourceEvent, error: sourceEventError } = await supabase
      .from("events")
      .select("id, slug, name")
      .eq("id", sourceRequest.event_id)
      .eq("photographer_id", photographer.id)
      .maybeSingle();

    if (sourceEventError) {
      console.error("Could not verify the source demo event.", {
        code: sourceEventError.code,
      });
      return { error: "We could not verify the source DEMO event." };
    }

    if (
      !sourceEvent ||
      !sourceEvent.slug.startsWith("demo-") ||
      !sourceEvent.name.startsWith("DEMO ONLY -") ||
      sourceRequest.guest_email.toLowerCase() === request.guest_email.toLowerCase()
    ) {
      return {
        error: "Choose a successful DEMO transaction from a different guest.",
      };
    }

    transactionId = source.bank_transaction_id;
    amountPaise = source.amount_paise;
    creditedUpiId = source.credited_upi_id;
    payerUpiId = source.payer_upi_id ?? payerUpiId;
    paymentReference = source.transaction_reference;
    transactionAt = source.transaction_at;
  } else if (validation.data.sourceTransactionRecordId) {
    return { error: "A source transaction is only used for duplicate tests." };
  }

  const simulation = await submitDemoBankNotification({
    recipientAddress: `${photographer.incomingEmailAlias}@${environment.BANK_EMAIL_DOMAIN}`,
    senderEmail,
    transaction: {
      transactionId,
      amountPaise,
      creditedUpiId,
      payerUpiId,
      paymentReference,
      transactionAt,
      timestampTrustworthy: true,
    },
  });

  if (!simulation.success) {
    return { error: simulation.error };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/demo");
  revalidatePath("/dashboard/transactions");

  if (simulation.transactionStatus === "PAID") {
    return {
      success:
        "DEMO SUCCESS: the bank transaction was matched and only this request’s selected photographs were unlocked.",
    };
  }

  if (simulation.transactionStatus === "DUPLICATE") {
    return {
      success:
        "DEMO DUPLICATE: the transaction ID was already used; this guest’s request was not paid and no additional purchase was created.",
    };
  }

  if (simulation.transactionStatus === "LATE_PAYMENT") {
    return {
      success:
        "DEMO LATE PAYMENT: the trusted transaction timestamp was after expiry; photographs remain locked.",
    };
  }

  if (simulation.outcome === "SENDER_REJECTED") {
    return {
      success:
        "DEMO REJECTED: the sender is not approved; the payment request remains unpaid.",
    };
  }

  return {
    success: `DEMO result: ${simulation.outcome}. No successful payment was confirmed.`,
  };
}
