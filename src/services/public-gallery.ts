import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { getServerEnvironment } from "@/lib/server-env";

const PHOTO_BUCKET = "photo-originals";
const PREVIEW_URL_TTL_SECONDS = 15 * 60;

export type PublicGalleryPhoto = {
  id: string;
  pricePaise: number;
  previewUrl: string;
};

export type PublicGalleryEvent = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  eventDate: string | null;
  location: string | null;
};

export type PublicGalleryResult =
  | { kind: "unavailable" }
  | { kind: "not-found" }
  | {
      kind: "ready";
      event: PublicGalleryEvent;
      photos: PublicGalleryPhoto[];
    };

export async function getPublicEventGallery(
  slug: string,
): Promise<PublicGalleryResult> {
  const environment = getServerEnvironment();

  if (!environment.SUPABASE_URL || !environment.SUPABASE_SECRET_KEY) {
    return { kind: "unavailable" };
  }

  const supabase = createAdminClient();
  const { data: galleryRows, error: galleryError } = await supabase.rpc(
    "get_public_event_gallery",
    { p_slug: slug },
  );

  if (galleryError) {
    throw new Error(`Could not load public event gallery: ${galleryError.message}`);
  }

  const eventRow = galleryRows?.[0];

  if (!eventRow || !eventRow.event_is_active) {
    return { kind: "not-found" };
  }

  const visiblePhotos = galleryRows.flatMap((row) =>
    row.photo_id &&
    row.photo_preview_path &&
    row.photo_price_paise !== null
      ? [{
          id: row.photo_id,
          preview_path: row.photo_preview_path,
          price_paise: row.photo_price_paise,
        }]
      : [],
  );

  const previewPaths = visiblePhotos.map((photo) => photo.preview_path);
  const previewUrls = new Map<string, string>();

  if (previewPaths.length > 0) {
    const { data: signedFiles, error: signingError } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(previewPaths, PREVIEW_URL_TTL_SECONDS);

    if (signingError) {
      throw new Error(`Could not prepare public photo previews: ${signingError.message}`);
    }

    for (const signedFile of signedFiles ?? []) {
      if (signedFile.error || !signedFile.path || !signedFile.signedUrl) {
        console.error("Could not sign an event preview.", {
          error: signedFile.error ?? "missing signed URL data",
        });
        continue;
      }

      previewUrls.set(signedFile.path, signedFile.signedUrl);
    }
  }

  return {
    kind: "ready",
    event: {
      id: eventRow.event_id,
      slug: eventRow.event_slug,
      name: eventRow.event_name,
      description: eventRow.event_description,
      eventDate: eventRow.event_date,
      location: eventRow.event_location,
    },
    photos: visiblePhotos.flatMap((photo) => {
      const previewUrl = previewUrls.get(photo.preview_path);
      return previewUrl
        ? [{ id: photo.id, pricePaise: photo.price_paise, previewUrl }]
        : [];
    }),
  };
}
