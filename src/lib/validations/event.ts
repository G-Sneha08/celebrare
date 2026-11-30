import { z } from "zod";

const optionalDate = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .refine((value) => {
    if (value === null) {
      return true;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, "Enter a valid event date.");

export const eventSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter an event name.")
    .max(120, "Event name must be 120 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(2000, "Description must be 2,000 characters or fewer.")
    .transform((value) => (value === "" ? null : value)),
  eventDate: optionalDate,
  location: z
    .string()
    .trim()
    .max(160, "Location must be 160 characters or fewer.")
    .transform((value) => (value === "" ? null : value)),
});

export const eventIdSchema = z.string().uuid("Invalid event identifier.");

export const eventStatusSchema = z.object({
  eventId: eventIdSchema,
  isActive: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export function createEventSlug(name: string, suffix: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");

  const safeBase = base || "event";
  const safeSuffix = suffix.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);

  return safeSuffix ? `${safeBase}-${safeSuffix}` : safeBase;
}
