import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { PhotoManagement } from "@/components/photo-management";
import { WorkspaceUnavailable } from "@/components/workspace-unavailable";
import { eventIdSchema } from "@/lib/validations/event";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { getPhotographerEvent } from "@/services/events";
import { getPhotographerPhotos } from "@/services/photos";

export const metadata: Metadata = {
  title: "Event photographs",
};

export const instant = false;

type EventPhotosPageProps = {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ storageCleanup?: string | string[] }>;
};

export default async function EventPhotosPage({
  params,
  searchParams,
}: EventPhotosPageProps) {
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

  const photos = await getPhotographerPhotos(photographer.id, event.id);
  const query = await searchParams;

  return (
    <PhotoManagement
      event={event}
      photos={photos}
      storageCleanupWarning={query.storageCleanup === "failed"}
    />
  );
}
