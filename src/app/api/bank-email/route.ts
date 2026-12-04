import { NextResponse } from "next/server";
import { getServerEnvironment } from "@/lib/server-env";
import { bankEmailPayloadSchema } from "@/lib/bank-email/contracts";
import {
  isFreshWebhookTimestamp,
  isValidWebhookNonce,
  parseRecipientAlias,
  verifyBankEmailBodySignature,
} from "@/lib/bank-email/protocol";
import { processBankEmailNotification } from "@/lib/bank-email/processor";

const MAX_BODY_BYTES = 32 * 1024;

async function readRequestBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) {
    return "";
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      totalBytes += value.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        void reader.cancel().catch((error: unknown) => {
          console.error("Could not cancel oversized bank email request body.", {
            message: error instanceof Error ? error.message : "Unknown error",
          });
        });
        return null;
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder().decode(bytes);
}

export async function POST(request: Request) {
  const environment = getServerEnvironment();

  if (
    !environment.WORKER_HMAC_SECRET ||
    !environment.BANK_EMAIL_DOMAIN ||
    !environment.SUPABASE_URL ||
    !environment.SUPABASE_SECRET_KEY
  ) {
    return NextResponse.json(
      { error: "Bank email processing is not configured." },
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

  const body = await readRequestBody(request);
  if (body === null) {
    return NextResponse.json({ error: "Request body is too large." }, {
      status: 413,
    });
  }

  const signatureValid = await verifyBankEmailBodySignature(
    environment.WORKER_HMAC_SECRET,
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

  const validation = bankEmailPayloadSchema.safeParse(unknownPayload);
  if (!validation.success) {
    return NextResponse.json({ error: "Invalid bank email payload." }, {
      status: 400,
    });
  }

  const expectedAlias = parseRecipientAlias(
    validation.data.recipientAddress,
    environment.BANK_EMAIL_DOMAIN,
  );
  if (validation.data.recipientAlias !== expectedAlias) {
    return NextResponse.json({ error: "Invalid recipient routing." }, {
      status: 400,
    });
  }

  try {
    const signedAt = new Date(Number(timestamp) * 1000).toISOString();
    const result = await processBankEmailNotification(
      validation.data,
      nonce,
      signedAt,
    );
    return NextResponse.json({
      accepted: true,
      outcome: result.outcome,
      transactionStatus: result.transaction_status,
      replayed: result.replayed,
    });
  } catch (error) {
    console.error("Bank email processing failed.", error);
    return NextResponse.json(
      { error: "Bank email processing failed." },
      { status: 500 },
    );
  }
}
