import "server-only";

import { parseServerEnvironment } from "@/lib/env-schema";

export function getServerEnvironment() {
  const result = parseServerEnvironment({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    APP_BASE_URL: process.env.APP_BASE_URL,
    DEMO_MODE: process.env.DEMO_MODE,
    DEMO_SIMULATOR_SECRET: process.env.DEMO_SIMULATOR_SECRET,
    WORKER_HMAC_SECRET: process.env.WORKER_HMAC_SECRET,
    BANK_EMAIL_DOMAIN: process.env.BANK_EMAIL_DOMAIN,
  });

  if (!result.success) {
    const invalidNames = [
      ...new Set(
        result.error.issues.flatMap((issue) =>
          issue.path.length > 0 ? [String(issue.path[0])] : [],
        ),
      ),
    ];
    throw new Error(
      `Invalid environment configuration: ${invalidNames.join(", ") || "check the supplied values"}.`,
    );
  }

  return result.data;
}

export function getPublicSupabaseEnvironment() {
  const result = parseServerEnvironment({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });

  if (!result.success) {
    const invalidNames = [
      ...new Set(
        result.error.issues.flatMap((issue) =>
          issue.path.length > 0 ? [String(issue.path[0])] : [],
        ),
      ),
    ];
    throw new Error(
      `Invalid Supabase public configuration: ${invalidNames.join(", ") || "check the supplied values"}.`,
    );
  }

  return {
    url: result.data.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: result.data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}
