import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getServerEnvironment } from "@/lib/server-env";
import type { Database } from "@/types/database";

export function createAdminClient() {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = getServerEnvironment();

  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error(
      "The Supabase admin client requires SUPABASE_URL and SUPABASE_SECRET_KEY.",
    );
  }

  return createSupabaseClient<Database>(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}
