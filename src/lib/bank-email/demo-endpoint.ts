import "server-only";

import { NextResponse } from "next/server";
import { getServerEnvironment } from "@/lib/server-env";
import { demoBankNotificationSchema } from "@/lib/bank-email/contracts";
import {
  isFreshWebhookTimestamp,
  isValidWebhookNonce,
  parseRecipientAlias,
  verifyBankEmailBodySignature,
  type BankEmailPayload,
} from "@/lib/bank-email/protocol";
import { processBankEmailNotification } from "@/lib/bank-email/processor";

const MAX_BODY_BYTES = 16 * 1024;

export async function handleDemoBankNotification(request: Request) {
  const environment = getServerEnvironment();

  if (
    process.env.NODE_ENV !== "development" ||
    environment.DEMO_MODE !== "true"
  ) {
    return new Response(null, { status: 404 });
  }

  if (
    !environment.DEMO_SIMULATOR_SECRET ||
    environment.DEMO_SIMULATOR_SECRET.length < 32 ||
    !environment.BANK_EMAIL_DOMAIN ||
    !environment.BANK_EMAIL_DOMAIN.endsWith(".invalid") ||
    !environment.SUPABASE_URL ||
    !environment.SUPABASE_SECRET_KEY
  ) {
    return NextResponse.json(
      { error: "Bank notification simulation is not configured." },
      { status: 503 },
    );
  }

  const timestamp = request.headers.get("x-celebrare-timestamp") ?? "";
  const nonce = request.headers.get("x-celebrare-nonce") ?? "";
  const signature = request.headers.get("x-celebrare-signature") ?? "";

  if (
    !isFreshWebhookTimestamp(timestamp, Date.now()) ||
    !isValidWebhookNonce(nonce)
  ) {
    return NextResponse.json({ error: "Invalid request authentication." }, {
      status: 401,
    });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body is too large." }, {
      status: 413,
    });
  }

  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body is too large." }, {
      status: 413,
    });
  }

  const signatureValid = await verifyBankEmailBodySignature(
    environment.DEMO_SIMULATOR_SECRET,
    timestamp,
    nonce,
    body,
    signature,
  );
  if (!signatureValid) {
    return NextResponse.json({ error: "Invalid request authentication." }, {
      status: 401,
    });
  }

  let unknownPayload: unknown;
  try {
    unknownPayload = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, {
      status: 400,
    });
  }

  const validation = demoBankNotificationSchema.safeParse(unknownPayload);
  if (!validation.success) {
    return NextResponse.json({ error: "Invalid test notification." }, {
      status: 400,
    });
  }

  const recipientAlias = parseRecipientAlias(
    validation.data.recipientAddress,
    environment.BANK_EMAIL_DOMAIN,
  );
  if (!recipientAlias) {
    return NextResponse.json({ error: "Invalid recipient routing." }, {
      status: 400,
    });
  }

  const payload: BankEmailPayload = {
    recipientAddress: validation.data.recipientAddress,
    recipientAlias,
    envelopeFrom: validation.data.senderEmail,
    senderEmail: validation.data.senderEmail,
    messageId: `DEMO TEST DATA ONLY ${nonce}`,
    authentication: {
      authservId: "mx.cloudflare.net",
      spf: "pass",
      dkim: "pass",
      dmarc: "pass",
    },
    parseStatus: "parsed",
    parserId: "DEMO TEST DATA ONLY",
    transaction: validation.data.transaction,
  };

  try {
    const signedAt = new Date(Number(timestamp) * 1000).toISOString();
    const result = await processBankEmailNotification(
      payload,
      `demo:${nonce}`,
      signedAt,
      true,
    );
    return NextResponse.json({
      accepted: true,
      testDataOnly: true,
      outcome: result.outcome,
      transactionStatus: result.transaction_status,
      replayed: result.replayed,
    });
  } catch (error) {
    console.error("Demo bank notification processing failed.", error);
    return NextResponse.json(
      { error: "Demo bank notification processing failed." },
      { status: 500 },
    );
  }
}
