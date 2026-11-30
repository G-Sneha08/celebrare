import { describe, expect, it } from "vitest";
import {
  parsePublicEnvironment,
  parseServerEnvironment,
} from "../src/lib/env-schema";

describe("environment validation", () => {
  it("allows an unconfigured environment during build", () => {
    expect(parseServerEnvironment({}).success).toBe(true);
    expect(parsePublicEnvironment({}).success).toBe(true);
  });

  it("requires the public Supabase URL and key together", () => {
    const result = parsePublicEnvironment({
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
    });

    expect(result.success).toBe(false);
  });

  it("validates URLs, demo mode, and minimum secret length", () => {
    expect(
      parseServerEnvironment({
        APP_BASE_URL: "not a url",
      }).success,
    ).toBe(false);
    expect(parseServerEnvironment({ DEMO_MODE: "yes" }).success).toBe(false);
    expect(
      parseServerEnvironment({ WORKER_HMAC_SECRET: "too-short" }).success,
    ).toBe(false);
  });

  it("accepts a complete optional Supabase server configuration", () => {
    expect(
      parseServerEnvironment({
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_SECRET_KEY: "server-only-secret",
        NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-key",
        APP_BASE_URL: "https://celebrare.example",
        DEMO_MODE: "false",
        DEMO_SIMULATOR_SECRET: "a".repeat(32),
        WORKER_HMAC_SECRET: "b".repeat(32),
      }).success,
    ).toBe(true);
  });
});
