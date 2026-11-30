import "server-only";

import { createClient } from "@/lib/supabase/server";

export type PhotographerPhoto = {
  id: string;
  pricePaise: number;
  isVisible: boolean;
  createdAt: string;
  previewUrl: string | null;
};

const PHOTO_BUCKET = "photo-originals";
const PREVIEW_URL_TTL_SECONDS = 5 * 60;

export async function getPhotographerPhotos(
  photographerId: string,
  eventId: string,
): Promise<PhotographerPhoto[]> {
  const supabase = await createClient();

  if (!supabase) {
    throw new Error("Supabase is not configured for photo management.");
  }

  const { data: photos, error } = await supabase
    .from("photos")
    .select("id, preview_path, price_paise, is_visible, created_at")
    .eq("event_id", eventId)
    .eq("photographer_id", photographerId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load event photographs: ${error.message}`);
  }

  const paths = (photos ?? [])
    .map((photo) => photo.preview_path)
    .filter((path): path is string => path !== null);
  const previewUrls = new Map<string, string>();

  if (paths.length > 0) {
    const { data: signedFiles, error: signingError } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(paths, PREVIEW_URL_TTL_SECONDS);

    if (signingError) {
      throw new Error(`Could not load private photo previews: ${signingError.message}`);
    }

    for (const signedFile of signedFiles ?? []) {
      if (signedFile.error || !signedFile.path || !signedFile.signedUrl) {
        throw new Error(
          `Could not sign a private photo preview: ${signedFile.error ?? "missing signed URL data"}`,
        );
      }

      previewUrls.set(signedFile.path, signedFile.signedUrl);
    }
  }

  return (photos ?? []).map((photo) => ({
    id: photo.id,
    pricePaise: photo.price_paise,
    isVisible: photo.is_visible,
    createdAt: photo.created_at,
    previewUrl: photo.preview_path
      ? previewUrls.get(photo.preview_path) ?? null
      : null,
  }));
}
