import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  hasTrustedCloudflareAuthentication,
  type BankEmailPayload,
} from "@/lib/bank-email/protocol";

export type BankEmailProcessingResult = {
  email_event_id: string;
  outcome: string;
  outcome_reason: string | null;
  transaction_status: string | null;
  payment_request_id: string | null;
  replayed: boolean;
};

export async function processBankEmailNotification(
  payload: BankEmailPayload,
  workerNonce: string,
  workerSignedAt: string,
  isDemo = false,
): Promise<BankEmailProcessingResult> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc(
    "process_bank_email_notification",
    {
      p_recipient_alias: payload.recipientAlias,
      p_sender_email: payload.senderEmail,
      p_envelope_from: payload.envelopeFrom,
      p_message_id: payload.messageId,
      p_worker_nonce: workerNonce,
      p_worker_signed_at: workerSignedAt,
      p_authentication_result: {
        ...payload.authentication,
        trusted: hasTrustedCloudflareAuthentication(payload.authentication),
        is_demo: isDemo,
      },
      p_parse_status: payload.parseStatus,
      p_parser_id: payload.parserId,
      p_transaction_id: payload.transaction?.transactionId ?? null,
      p_amount_paise: payload.transaction?.amountPaise ?? null,
      p_credited_upi_id: payload.transaction?.creditedUpiId ?? null,
      p_payer_upi_id: payload.transaction?.payerUpiId ?? null,
      p_payment_reference: payload.transaction?.paymentReference ?? null,
      p_transaction_at: payload.transaction?.transactionAt ?? null,
      p_timestamp_trustworthy:
        payload.transaction?.timestampTrustworthy ?? false,
      p_is_demo: isDemo,
    },
  );

  if (error) {
    throw new Error(`Could not process bank email: ${error.message}`);
  }

  const result = data?.[0];
  if (!result) {
    throw new Error("Bank email processing RPC returned no result.");
  }

  return result;
}
