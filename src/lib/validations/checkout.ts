import { z } from "zod";

export const eventSlugSchema = z
  .string()
  .trim()
  .min(1, "Event link is required.")
  .max(120, "Invalid event link.")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid event link.");

export const guestCheckoutSchema = z.object({
  eventSlug: eventSlugSchema,
  photoIds: z
    .array(z.string().uuid("Invalid photograph selection."))
    .min(1, "Select at least one photograph.")
    .refine((photoIds) => new Set(photoIds).size === photoIds.length, {
      message: "A photograph was selected more than once.",
    }),
  guestEmail: z
    .string()
    .trim()
    .min(1, "Enter your email address.")
    .max(254, "Email address is too long.")
    .email("Enter a valid email address."),
});

const quotedPhotoSchema = z.object({
  photoId: z.string().uuid("Invalid photograph selection."),
  pricePaise: z
    .number()
    .int()
    .min(1)
    .max(2_147_483_647),
});

export const guestPaymentRequestSchema = guestCheckoutSchema
  .extend({
    idempotencyKey: z.string().uuid("Invalid checkout attempt."),
    quotedItems: z
      .array(quotedPhotoSchema)
      .min(1, "Review the selected photographs before paying.")
      .refine(
        (items) =>
          new Set(items.map((item) => item.photoId)).size === items.length,
        "A photograph was included more than once.",
      ),
  })
  .superRefine((input, context) => {
    const selectedIds = [...input.photoIds].sort();
    const quotedIds = input.quotedItems.map((item) => item.photoId).sort();

    if (
      selectedIds.length !== quotedIds.length ||
      selectedIds.some((photoId, index) => photoId !== quotedIds[index])
    ) {
      context.addIssue({
        code: "custom",
        message: "Review prices for every selected photograph.",
        path: ["quotedItems"],
      });
    }
  });

export const guestPaymentStatusRequestSchema = z.string().uuid();
