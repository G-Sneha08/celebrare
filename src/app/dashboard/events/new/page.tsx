import type { Metadata } from "next";
import { connection } from "next/server";
import { EventForm } from "@/components/event-form";
import { EventFormPageShell } from "@/components/event-management";
import { WorkspaceUnavailable } from "@/components/workspace-unavailable";
import { createEventAction } from "@/app/dashboard/events/actions";
import { getCurrentPhotographer } from "@/lib/auth/photographer";

export const metadata: Metadata = {
  title: "Create event",
};

export const instant = false;

export default async function NewEventPage() {
  await connection();
  const photographer = await getCurrentPhotographer();

  if (!photographer) {
    return <WorkspaceUnavailable />;
  }

  return (
    <EventFormPageShell
      description="Add the details for an event in your workspace."
      title="Create an event"
    >
      <EventForm action={createEventAction} />
    </EventFormPageShell>
  );
}
