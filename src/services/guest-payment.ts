import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { GuestPaymentRequestView } from "@/types/database";

const PHOTO_BUCKET = "photo-originals";
const PURCHASED_PHOTO_URL_TTL_SECONDS = 5 * 60;
const ORIGINAL_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "avif"]);

export type GuestPaymentRequestWithItems = {
  request: GuestPaymentRequestView;
  items: Array<{ photoId: string; pricePaise: number }>;
};

export type GuestPurchasedPhoto = {
  photoId: string;
  previewUrl: string | null;
  downloadUrl: string;
};

export async function getGuestPaymentRequest(
  requestId: string,
  guestSessionId: string,
): Promise<GuestPaymentRequestWithItems | null> {
  const supabase = createAdminClient();
  const { data: requests, error: requestError } = await supabase.rpc(
    "get_guest_payment_request",
    {
      p_request_id: requestId,
      p_guest_session_id: guestSessionId,
    },
  );

  if (requestError) {
    throw new Error(
      `Could not load guest payment request: ${requestError.message}`,
    );
  }

  const request = requests?.[0];

  if (!request) {
    return null;
  }

  const { data: items, error: itemsError } = await supabase.rpc(
    "get_guest_payment_request_items",
    {
      p_request_id: requestId,
      p_guest_session_id: guestSessionId,
    },
  );

  if (itemsError) {
    throw new Error(
      `Could not load guest payment request items: ${itemsError.message}`,
    );
  }

  return {
    request,
    items: (items ?? []).map((item) => ({
      photoId: item.photo_id,
      pricePaise: item.unit_price_paise,
    })),
  };
}

export async function getGuestPurchasedPhotos(
  requestId: string,
  guestSessionId: string,
): Promise<GuestPurchasedPhoto[]> {
  const supabase = createAdminClient();
  const { data: photos, error: photosError } = await supabase.rpc(
    "get_guest_purchased_photos",
    {
      p_request_id: requestId,
      p_guest_session_id: guestSessionId,
    },
  );

  if (photosError) {
    throw new Error(
      `Could not authorize purchased photographs: ${photosError.message}`,
    );
  }

  const authorizedPhotos: GuestPurchasedPhoto[] = [];

  for (const [index, photo] of (photos ?? []).entries()) {
    const ownerPrefix = `${photo.photographer_id}/${photo.event_id}/`;
    const expectedOriginalPrefix = `${ownerPrefix}${photo.photo_id}-original.`;
    const expectedPreviewPath =
      `${ownerPrefix}${photo.photo_id}-preview.webp`;
    const extension = /\.([a-z0-9]+)$/i.exec(photo.original_path)?.[1]
      ?.toLowerCase();

    if (
      !extension ||
      !ORIGINAL_EXTENSIONS.has(extension)
    ) {
      throw new Error("Purchased photograph has an unsupported original format.");
    }

    if (
      photo.original_path !== `${expectedOriginalPrefix}${extension}` ||
      (photo.preview_path !== null &&
        photo.preview_path !== expectedPreviewPath)
    ) {
      throw new Error("Purchased photograph storage ownership is invalid.");
    }

    const storage = supabase.storage.from(PHOTO_BUCKET);
    const { data: originalFile, error: originalError } =
      await storage.createSignedUrl(
        photo.original_path,
        PURCHASED_PHOTO_URL_TTL_SECONDS,
        { download: `photograph-${index + 1}.${extension}` },
      );

    if (originalError || !originalFile?.signedUrl) {
      console.error("Could not sign an authorized purchased original.", {
        code: originalError?.name,
        photoId: photo.photo_id,
      });
      throw new Error("Could not prepare a purchased photograph download.");
    }

    let previewUrl: string | null = null;
    if (photo.preview_path) {
      const { data: previewFile, error: previewError } =
        await storage.createSignedUrl(
          photo.preview_path,
          PURCHASED_PHOTO_URL_TTL_SECONDS,
        );

      if (previewError || !previewFile?.signedUrl) {
        console.error("Could not sign an authorized purchased preview.", {
          code: previewError?.name,
          photoId: photo.photo_id,
        });
        throw new Error("Could not prepare a purchased photograph preview.");
      }

      previewUrl = previewFile.signedUrl;
    }

    authorizedPhotos.push({
      photoId: photo.photo_id,
      previewUrl,
      downloadUrl: originalFile.signedUrl,
    });
  }

  return authorizedPhotos;
}
