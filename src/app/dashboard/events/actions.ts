"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import {
  createEventSlug,
  eventIdSchema,
  eventSchema,
  eventStatusSchema,
} from "@/lib/validations/event";
import { createClient } from "@/lib/supabase/server";

export type EventActionState = {
  error?: string;
};

function parseEventForm(formData: FormData) {
  return eventSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") ?? "",
    eventDate: formData.get("eventDate") ?? "",
    location: formData.get("location") ?? "",
  });
}

async function getActionContext() {
  const photographer = await getCurrentPhotographer();

  if (!photographer) {
    return { error: "Connect Supabase before managing events." } as const;
  }

  const supabase = await createClient();

  if (!supabase) {
    return { error: "Connect Supabase before managing events." } as const;
  }

  return { photographer, supabase } as const;
}

export async function createEventAction(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const validation = parseEventForm(formData);

  if (!validation.success) {
    return { error: validation.error.issues[0]?.message ?? "Check the event details." };
  }

  const context = await getActionContext();

  if ("error" in context) {
    return { error: context.error };
  }

  const { error } = await context.supabase.from("events").insert({
    photographer_id: context.photographer.id,
    name: validation.data.name,
    description: validation.data.description,
    event_date: validation.data.eventDate,
    location: validation.data.location,
    slug: createEventSlug(validation.data.name, randomUUID()),
  });

  if (error) {
    console.error("Event creation failed.", { code: error.code });
    return {
      error:
        error.code === "23505"
          ? "That event URL already exists. Please submit again to generate another."
          : "We could not create the event. Please try again.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/events");
  redirect("/dashboard/events?created=1");
}

export async function updateEventAction(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const eventId = eventIdSchema.safeParse(formData.get("eventId"));
  const validation = parseEventForm(formData);

  if (!eventId.success) {
    return { error: "This event could not be identified. Return to your event list." };
  }

  if (!validation.success) {
    return { error: validation.error.issues[0]?.message ?? "Check the event details." };
  }

  const context = await getActionContext();

  if ("error" in context) {
    return { error: context.error };
  }

  const { data, error } = await context.supabase
    .from("events")
    .update({
      name: validation.data.name,
      description: validation.data.description,
      event_date: validation.data.eventDate,
      location: validation.data.location,
    })
    .eq("id", eventId.data)
    .eq("photographer_id", context.photographer.id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Event update failed.", { code: error.code });
    return { error: "We could not update the event. Please try again." };
  }

  if (!data) {
    return { error: "This event was not found or is no longer available to you." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/events");
  revalidatePath(`/dashboard/events/${eventId.data}/edit`);
  redirect("/dashboard/events?updated=1");
}

export async function setEventStatusAction(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const validation = eventStatusSchema.safeParse({
    eventId: formData.get("eventId"),
    isActive: formData.get("isActive"),
  });

  if (!validation.success) {
    return { error: "Invalid event status request." };
  }

  const context = await getActionContext();

  if ("error" in context) {
    return { error: context.error };
  }

  const { data, error } = await context.supabase
    .from("events")
    .update({ is_active: validation.data.isActive })
    .eq("id", validation.data.eventId)
    .eq("photographer_id", context.photographer.id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Event status update failed.", { code: error.code });
    return { error: "We could not change this event’s status. Please try again." };
  }

  if (!data) {
    return { error: "This event was not found or is no longer available to you." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/events");
  return {};
}

export async function deleteEventAction(
  _previousState: EventActionState,
  formData: FormData,
): Promise<EventActionState> {
  const validation = eventIdSchema.safeParse(formData.get("eventId"));

  if (!validation.success) {
    return { error: "Invalid event identifier." };
  }

  const context = await getActionContext();

  if ("error" in context) {
    return { error: context.error };
  }

  const { count: photoCount, error: photoCountError } = await context.supabase
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("event_id", validation.data)
    .eq("photographer_id", context.photographer.id);

  if (photoCountError) {
    console.error("Event photo check failed.", { code: photoCountError.code });
    return { error: "We could not verify this event’s photos. Please try again." };
  }

  if ((photoCount ?? 0) > 0) {
    return {
      error:
        "This event contains photographs. Remove its photos before deleting the event.",
    };
  }

  const { data, error } = await context.supabase
    .from("events")
    .delete()
    .eq("id", validation.data)
    .eq("photographer_id", context.photographer.id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Event deletion failed.", { code: error.code });
    return {
      error:
        error.code === "23503"
          ? "This event has purchase or transaction history and cannot be deleted. Deactivate it instead."
          : "We could not delete this event. Please try again.",
    };
  }

  if (!data) {
    return { error: "This event was not found or is no longer available to you." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/events");
  return {};
}
