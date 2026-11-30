import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { EventForm } from "@/components/event-form";
import { EventFormPageShell } from "@/components/event-management";
import { WorkspaceUnavailable } from "@/components/workspace-unavailable";
import { updateEventAction } from "@/app/dashboard/events/actions";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { eventIdSchema } from "@/lib/validations/event";
import { getPhotographerEvent } from "@/services/events";

export const metadata: Metadata = {
  title: "Edit event",
};

export const instant = false;

type EditEventPageProps = {
  params: Promise<{ eventId: string }>;
};

export default async function EditEventPage({
  params,
}: EditEventPageProps) {
  await connection();
  const photographer = await getCurrentPhotographer();

  if (!photographer) {
    return <WorkspaceUnavailable />;
  }

  const { eventId } = await params;
  const validation = eventIdSchema.safeParse(eventId);

  if (!validation.success) {
    notFound();
  }

  const event = await getPhotographerEvent(photographer.id, validation.data);

  if (!event) {
    notFound();
  }

  return (
    <EventFormPageShell
      description="Update the event details. Its gallery URL will stay the same."
      title="Edit event"
    >
      <EventForm action={updateEventAction} initialValues={event} />
    </EventFormPageShell>
  );
}
