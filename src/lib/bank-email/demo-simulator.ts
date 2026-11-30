import "server-only";

import { randomUUID } from "node:crypto";
import { demoBankNotificationSchema } from "@/lib/bank-email/contracts";
import { handleDemoBankNotification } from "@/lib/bank-email/demo-endpoint";
import { signBankEmailBody } from "@/lib/bank-email/protocol";
import { getServerEnvironment } from "@/lib/server-env";
import { z } from "zod";

const demoResultSchema = z.object({
  accepted: z.literal(true),
  testDataOnly: z.literal(true),
  outcome: z.string(),
  transactionStatus: z.string().nullable(),
  replayed: z.boolean(),
});

export type DemoNotificationInput = z.infer<typeof demoBankNotificationSchema>;

export type DemoNotificationResult =
  | { success: true; outcome: string; transactionStatus: string | null }
  | { success: false; error: string };

export async function submitDemoBankNotification(
  input: DemoNotificationInput,
): Promise<DemoNotificationResult> {
  const environment = getServerEnvironment();

  if (
    process.env.NODE_ENV !== "development" ||
    environment.DEMO_MODE !== "true" ||
    !environment.DEMO_SIMULATOR_SECRET ||
    environment.DEMO_SIMULATOR_SECRET.length < 32 ||
    !environment.BANK_EMAIL_DOMAIN ||
    !environment.BANK_EMAIL_DOMAIN.endsWith(".invalid") ||
    !environment.SUPABASE_URL ||
    !environment.SUPABASE_SECRET_KEY
  ) {
    return {
      success: false,
      error: "The development-only demo simulator is not configured.",
    };
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomUUID();
  const body = JSON.stringify(input);
  const signature = await signBankEmailBody(
    environment.DEMO_SIMULATOR_SECRET,
    timestamp,
    nonce,
    body,
  );
  const request = new Request("https://demo.invalid/api/demo/bank-notification", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-celebrare-timestamp": timestamp,
      "x-celebrare-nonce": nonce,
      "x-celebrare-signature": signature,
    },
    body,
  });
  const response = await handleDemoBankNotification(request);
  const isJson = response.headers.get("content-type")?.includes("application/json");
  const responseBody: unknown = isJson ? await response.json() : null;

  if (!response.ok) {
    const errorResult = z.object({ error: z.string() }).safeParse(responseBody);
    return {
      success: false,
      error: errorResult.success
        ? errorResult.data.error
        : "The demo notification could not be processed.",
    };
  }

  const result = demoResultSchema.safeParse(responseBody);
  if (!result.success) {
    return {
      success: false,
      error: "The demo notification returned an invalid result.",
    };
  }

  return {
    success: true,
    outcome: result.data.outcome,
    transactionStatus: result.data.transactionStatus,
  };
}
