"use server";

import { revalidatePath } from "next/cache";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { createClient } from "@/lib/supabase/server";
import {
  photographerEmailSchema,
  photographerProfileSchema,
} from "@/lib/validations/photographer-settings";

export type SettingsActionState = {
  error?: string;
  success?: string;
};

async function getSettingsContext() {
  const photographer = await getCurrentPhotographer();
  const supabase = await createClient();

  if (!photographer || !supabase) {
    return null;
  }

  return { photographer, supabase };
}

export async function updatePhotographerProfileAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const validation = photographerProfileSchema.safeParse({
    fullName: formData.get("fullName"),
    upiId: formData.get("upiId"),
  });

  if (!validation.success) {
    return {
      error: validation.error.issues[0]?.message ?? "Check your profile details.",
    };
  }

  const context = await getSettingsContext();

  if (!context) {
    return { error: "Connect Supabase before updating your profile." };
  }

  const { data, error } = await context.supabase
    .from("photographers")
    .update({
      full_name: validation.data.fullName,
      upi_id: validation.data.upiId,
    })
    .eq("id", context.photographer.id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Photographer profile update failed.", { code: error.code });
    return { error: "We could not save your profile. Please try again." };
  }

  if (!data) {
    return { error: "Your profile was not found or is no longer available." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/settings");
  return { success: "Profile details saved." };
}

export async function requestPhotographerEmailChangeAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const validation = photographerEmailSchema.safeParse({
    email: formData.get("email"),
  });

  if (!validation.success) {
    return {
      error: validation.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  }

  const context = await getSettingsContext();

  if (!context) {
    return { error: "Connect Supabase before updating your email." };
  }

  if (validation.data.email.toLowerCase() === context.photographer.email.toLowerCase()) {
    return { error: "That is already the email address on your account." };
  }

  const { error } = await context.supabase.auth.updateUser({
    email: validation.data.email,
  });

  if (error) {
    console.error("Photographer email change request failed.", {
      code: error.code,
    });
    return {
      error:
        "We could not request an email change. Check the address and try again.",
    };
  }

  revalidatePath("/dashboard/settings");
  return {
    success:
      "Check your new email inbox for Supabase’s confirmation link. Your profile email updates after confirmation.",
  };
}
