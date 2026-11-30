import "server-only";

import { createClient } from "@/lib/supabase/server";

export type PhotographerEvent = {
  id: string;
  name: string;
  description: string | null;
  eventDate: string | null;
  location: string | null;
  slug: string;
  isActive: boolean;
  createdAt: string;
};

export async function getPhotographerEvents(
  photographerId: string,
): Promise<PhotographerEvent[]> {
  const supabase = await createClient();

  if (!supabase) {
    throw new Error("Supabase is not configured for event management.");
  }

  const { data, error } = await supabase
    .from("events")
    .select("id, name, description, event_date, location, slug, is_active, created_at")
    .eq("photographer_id", photographerId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load photographer events: ${error.message}`);
  }

  return (data ?? []).map((event) => ({
    id: event.id,
    name: event.name,
    description: event.description,
    eventDate: event.event_date,
    location: event.location,
    slug: event.slug,
    isActive: event.is_active,
    createdAt: event.created_at,
  }));
}

export async function getPhotographerEvent(
  photographerId: string,
  eventId: string,
) {
  const supabase = await createClient();

  if (!supabase) {
    throw new Error("Supabase is not configured for event management.");
  }

  const { data, error } = await supabase
    .from("events")
    .select("id, name, description, event_date, location, slug, is_active")
    .eq("id", eventId)
    .eq("photographer_id", photographerId)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load the event: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return {
    id: data.id,
    name: data.name,
    description: data.description ?? "",
    eventDate: data.event_date ?? "",
    location: data.location ?? "",
    slug: data.slug,
    isActive: data.is_active,
  };
}
