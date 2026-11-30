import { z } from "zod";
import { eventIdSchema } from "./event";

export const MAX_PHOTO_BYTES = 50 * 1024 * 1024;
export const MAX_PREVIEW_BYTES = 4 * 1024 * 1024;
export const MAX_PRICE_PAISE = 2_147_483_647;

export const photoMimeSchema = z.enum([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

export type PhotoMime = z.infer<typeof photoMimeSchema>;

const photoIdSchema = z.string().uuid("Invalid photograph identifier.");

export const photoUploadIntentSchema = z.object({
  eventId: eventIdSchema,
  fileType: photoMimeSchema,
  fileSize: z.number().int().positive().max(MAX_PHOTO_BYTES),
  pricePaise: z.number().int().min(1).max(MAX_PRICE_PAISE),
});

export const photoFinalizeSchema = photoUploadIntentSchema.extend({
  photoId: photoIdSchema,
});

export const photoDeleteSchema = z.object({
  eventId: eventIdSchema,
  photoId: photoIdSchema,
});

export const photoUploadCleanupSchema = photoDeleteSchema.extend({
  fileType: photoMimeSchema,
});

export const photoUpdateSchema = z.object({
  eventId: eventIdSchema,
  photoId: photoIdSchema,
  priceRupees: z
    .string()
    .trim()
    .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/, "Enter a price with up to 2 decimals.")
    .transform((value) => {
      const [rupees, paise = ""] = value.split(".");
      return Number(rupees) * 100 + Number(paise.padEnd(2, "0"));
    })
    .pipe(
      z
        .number()
        .int()
        .min(1, "Price must be at least ₹0.01.")
        .max(MAX_PRICE_PAISE, "Price is too high."),
    ),
  isVisible: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export function parsePriceToPaise(value: string): number | null {
  const parsed = z
    .string()
    .trim()
    .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/)
    .transform((price) => {
      const [rupees, paise = ""] = price.split(".");
      return Number(rupees) * 100 + Number(paise.padEnd(2, "0"));
    })
    .safeParse(value);

  if (
    !parsed.success ||
    !Number.isSafeInteger(parsed.data) ||
    parsed.data < 1 ||
    parsed.data > MAX_PRICE_PAISE
  ) {
    return null;
  }

  return parsed.data;
}

export function getPhotoFileExtension(fileType: PhotoMime): string {
  switch (fileType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/avif":
      return "avif";
  }
}
