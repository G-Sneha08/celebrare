import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { PublicEventGallery } from "@/components/public-event-gallery";
import { PublicGalleryUnavailable } from "@/components/public-gallery-unavailable";
import { eventSlugSchema } from "@/lib/validations/checkout";
import { getPublicEventGallery } from "@/services/public-gallery";

export const metadata: Metadata = {
  title: "Event gallery",
};

export const instant = false;

type PublicEventPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function PublicEventPage({
  params,
}: PublicEventPageProps) {
  await connection();
  const { slug } = await params;
  const validation = eventSlugSchema.safeParse(slug);

  if (!validation.success) {
    notFound();
  }

  const result = await getPublicEventGallery(validation.data);

  if (result.kind === "not-found") {
    notFound();
  }

  if (result.kind === "unavailable") {
    return <PublicGalleryUnavailable />;
  }

  return <PublicEventGallery event={result.event} photos={result.photos} />;
}
