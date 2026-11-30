import { z } from "zod";

const authenticationStatusSchema = z.enum([
  "pass",
  "fail",
  "softfail",
  "neutral",
  "none",
  "temperror",
  "permerror",
  "unavailable",
]);

const authenticationSchema = z.object({
  authservId: z.string().max(255).nullable(),
  spf: authenticationStatusSchema,
  dkim: authenticationStatusSchema,
  dmarc: authenticationStatusSchema,
}).strict();

const transactionSchema = z.object({
  transactionId: z.string().trim().min(1).max(256).nullable(),
  amountPaise: z.number().int().min(1).max(2_147_483_647).nullable(),
  creditedUpiId: z.string().trim().min(1).max(256).nullable(),
  payerUpiId: z.string().trim().min(1).max(256).nullable(),
  paymentReference: z.string().trim().min(1).max(256).nullable(),
  transactionAt: z.string().datetime({ offset: true }).nullable(),
  timestampTrustworthy: z.boolean(),
}).strict();

export const bankEmailPayloadSchema = z.object({
  recipientAddress: z.string().trim().min(1).max(320),
  recipientAlias: z.string().regex(/^[a-f0-9]{32}$/i).nullable(),
  envelopeFrom: z.string().trim().min(1).max(254).nullable(),
  senderEmail: z.string().trim().min(1).max(254).nullable(),
  messageId: z.string().trim().min(1).max(500).nullable(),
  authentication: authenticationSchema,
  parseStatus: z.enum(["parsed", "unsupported"]),
  parserId: z.string().trim().min(1).max(100).nullable(),
  transaction: transactionSchema.nullable(),
}).strict().superRefine((payload, context) => {
  if (
    (payload.parseStatus === "parsed") !==
    (payload.parserId !== null && payload.transaction !== null)
  ) {
    context.addIssue({
      code: "custom",
      message: "Parser result fields are inconsistent.",
      path: ["parseStatus"],
    });
  }
});

export const demoBankNotificationSchema = z.object({
  recipientAddress: z.string().trim().min(1).max(320),
  senderEmail: z.string().trim().min(1).max(254),
  transaction: transactionSchema.extend({
    transactionId: z.string().trim().min(1).max(256),
    amountPaise: z.number().int().min(1).max(2_147_483_647),
    creditedUpiId: z.string().trim().min(1).max(256),
  }),
}).strict();
