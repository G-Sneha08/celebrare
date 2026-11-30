import { describe, expect, it } from "vitest";
import {
  createEventSlug,
  eventSchema,
} from "../src/lib/validations/event";

describe("event validation and public slug generation", () => {
  it("normalizes event input and accepts an empty optional date", () => {
    const result = eventSchema.safeParse({
      name: "  Maya & Arjun’s Wedding ",
      description: "  An evening together. ",
      eventDate: "",
      location: "  Jaipur ",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        name: "Maya & Arjun’s Wedding",
        description: "An evening together.",
        eventDate: null,
        location: "Jaipur",
      });
    }
  });

  it("rejects invalid calendar dates and blank event names", () => {
    expect(
      eventSchema.safeParse({
        name: "Reception",
        description: "",
        eventDate: "2026-02-30",
        location: "",
      }).success,
    ).toBe(false);
    expect(
      eventSchema.safeParse({
        name: "  ",
        description: "",
        eventDate: "",
        location: "",
      }).success,
    ).toBe(false);
  });

  it("generates lowercase URL-safe slugs with a uniqueness suffix", () => {
    expect(createEventSlug("  Déjà Vu & Friends ", "a1b2-c3d4")).toBe(
      "deja-vu-friends-a1b2c3d4",
    );
    expect(createEventSlug("東京", "c0ffee")).toBe("event-c0ffee");
  });
});
