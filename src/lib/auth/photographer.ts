import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function getCurrentPhotographer() {
  const supabase = await createClient();

  if (!supabase) {
    return null;
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError && authError.name !== "AuthSessionMissingError") {
    throw new Error(`Could not verify the current session: ${authError.message}`);
  }

  if (!user) {
    redirect("/login");
  }

  const { data: profile, error: profileError } = await supabase
    .from("photographers")
    .select(
      "full_name, email, upi_id, bank_sender_allowlist, incoming_email_alias",
    )
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Could not load the photographer profile: ${profileError.message}`);
  }

  if (!profile) {
    throw new Error(
      "The photographer profile is missing. Apply the Celebrare Supabase migration, then sign in again.",
    );
  }

  return {
    id: user.id,
    name: profile.full_name,
    email: profile.email,
    upiId: profile.upi_id,
    bankSenderAllowlist: profile.bank_sender_allowlist,
    incomingEmailAlias: profile.incoming_email_alias,
  };
}
