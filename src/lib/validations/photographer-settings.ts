import { z } from "zod";
import { emailSchema, upiIdSchema } from "@/lib/validations/auth";

const optionalUpiIdSchema = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? null : value,
  upiIdSchema.nullable(),
);

export const photographerProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter a name with at least 2 characters.")
    .max(80, "Name must be 80 characters or fewer."),
  upiId: optionalUpiIdSchema,
});

export const photographerEmailSchema = z.object({
  email: emailSchema,
});
