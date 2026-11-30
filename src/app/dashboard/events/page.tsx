import type { Metadata } from "next";
import { connection } from "next/server";
import { EventManagement } from "@/components/event-management";
import { WorkspaceUnavailable } from "@/components/workspace-unavailable";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { getPhotographerEvents } from "@/services/events";

export const metadata: Metadata = {
  title: "Events",
};

export const instant = false;

type EventsPageProps = {
  searchParams: Promise<{
    created?: string | string[];
    updated?: string | string[];
  }>;
};

export default async function EventsPage({
  searchParams,
}: EventsPageProps) {
  await connection();
  const photographer = await getCurrentPhotographer();

  if (!photographer) {
    return <WorkspaceUnavailable />;
  }

  const events = await getPhotographerEvents(photographer.id);
  const params = await searchParams;
  const notice =
    params.created === "1"
      ? "Event created."
      : params.updated === "1"
        ? "Event updated."
        : undefined;

  return <EventManagement events={events} notice={notice} />;
}
