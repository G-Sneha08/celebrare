"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { detectImageMime } from "@/lib/photos/image-validation";
import {
  getPhotoFileExtension,
  MAX_PHOTO_BYTES,
  MAX_PREVIEW_BYTES,
  photoDeleteSchema,
  photoFinalizeSchema,
  photoUpdateSchema,
  photoUploadCleanupSchema,
  photoUploadIntentSchema,
  type PhotoMime,
} from "@/lib/validations/photo";
import { createClient } from "@/lib/supabase/server";

const PHOTO_BUCKET = "photo-originals";
const ORIGINAL_URL_TTL_SECONDS = 60;
const PHOTO_CONTENT_TIMEOUT_MS = 15_000;

export type PhotoActionState = {
  error?: string;
  success?: string;
};

type PhotoUploadIntent = {
  photoId: string;
  originalSignedUrl: string;
  previewSignedUrl: string;
};

async function getActionContext() {
  const photographer = await getCurrentPhotographer();

  if (!photographer) {
    return { error: "Sign in before managing photographs." } as const;
  }

  const supabase = await createClient();

  if (!supabase) {
    return { error: "Connect Supabase before managing photographs." } as const;
  }

  return { photographer, supabase } as const;
}

async function ownsEvent(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  eventId: string,
  photographerId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("events")
    .select("id")
    .eq("id", eventId)
    .eq("photographer_id", photographerId)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not verify event ownership: ${error.message}`);
  }

  return data !== null;
}

function getPhotoPaths(
  photographerId: string,
  eventId: string,
  photoId: string,
  fileType: PhotoMime,
) {
  const prefix = `${photographerId}/${eventId}/${photoId}`;

  return {
    originalPath: `${prefix}-original.${getPhotoFileExtension(fileType)}`,
    previewPath: `${prefix}-preview.webp`,
  };
}

export async function createPhotoUploadIntentAction(
  input: unknown,
): Promise<{ error?: string; upload?: PhotoUploadIntent }> {
  const validation = photoUploadIntentSchema.safeParse(input);

  if (!validation.success) {
    return { error: validation.error.issues[0]?.message ?? "Invalid photo upload." };
  }

  const context = await getActionContext();

  if ("error" in context) {
    return { error: context.error };
  }

  let eventExists: boolean;

  try {
    eventExists = await ownsEvent(
      context.supabase,
      validation.data.eventId,
      context.photographer.id,
    );
  } catch (error) {
    console.error("Photo upload event check failed.", error);
    return { error: "We could not verify this event. Please try again." };
  }

  if (!eventExists) {
    return { error: "This event was not found or is no longer available to you." };
  }

  const photoId = randomUUID();
  const { originalPath, previewPath } = getPhotoPaths(
    context.photographer.id,
    validation.data.eventId,
    photoId,
    validation.data.fileType,
  );
  const storage = context.supabase.storage.from(PHOTO_BUCKET);
  const { data: originalUpload, error: originalError } =
    await storage.createSignedUploadUrl(originalPath, { upsert: false });

  if (originalError) {
    console.error("Photo upload authorization failed.", {
      code: originalError.name,
    });
    return { error: "We could not prepare a secure photo upload." };
  }

  const { data: previewUpload, error: previewError } =
    await storage.createSignedUploadUrl(previewPath, { upsert: false });

  if (previewError) {
    console.error("Photo preview authorization failed.", {
      code: previewError.name,
    });
    return { error: "We could not prepare a secure photo preview upload." };
  }

  return {
    upload: {
      photoId,
      originalSignedUrl: originalUpload.signedUrl,
      previewSignedUrl: previewUpload.signedUrl,
    },
  };
}

async function verifyStoredImage(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  path: string,
  expectedMime: PhotoMime,
  expectedSize: number | undefined,
  maxSize: number,
): Promise<string | null> {
  const storage = supabase.storage.from(PHOTO_BUCKET);
  const { data: fileInfo, error: infoError } = await storage.info(path);

  if (infoError || !fileInfo) {
    console.error("Photo storage metadata check failed.", {
      code: infoError?.name,
    });
    return "An uploaded image could not be verified. Please retry the upload.";
  }

  if (
    !fileInfo.size ||
    fileInfo.size < 1 ||
    fileInfo.size > maxSize ||
    (expectedSize !== undefined && fileInfo.size !== expectedSize)
  ) {
    return "The uploaded image has an invalid file size.";
  }

  if (fileInfo.contentType?.toLowerCase() !== expectedMime) {
    return "The uploaded image type does not match the selected file type.";
  }

  const { data: signedFile, error: signingError } = await storage.createSignedUrl(
    path,
    ORIGINAL_URL_TTL_SECONDS,
  );

  if (signingError || !signedFile) {
    console.error("Photo content verification URL failed.", {
      code: signingError?.name,
    });
    return "We could not verify the uploaded image content.";
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      PHOTO_CONTENT_TIMEOUT_MS,
    );
    let firstChunk: Uint8Array | undefined;

    try {
      const response = await fetch(signedFile.signedUrl, {
        cache: "no-store",
        headers: { Range: "bytes=0-63" },
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        return "We could not verify the uploaded image content.";
      }

      const reader = response.body.getReader();
      const { value } = await reader.read();
      firstChunk = value;
    } finally {
      clearTimeout(timeoutId);
      controller.abort();
    }

    if (!firstChunk || detectImageMime(firstChunk) !== expectedMime) {
      return "The uploaded file content is not a valid image of the selected type.";
    }
  } catch (error) {
    console.error("Photo content verification failed.", error);
    return "We could not verify the uploaded image content.";
  }

  return null;
}

async function removeUploadedObjects(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  paths: string[],
): Promise<boolean> {
  const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(paths);

  if (error) {
    console.error("Private photo object cleanup failed.", { code: error.name });
    return false;
  }

  return true;
}

export async function finalizePhotoUploadAction(
  input: unknown,
): Promise<PhotoActionState> {
  const validation = photoFinalizeSchema.safeParse(input);

  if (!validation.success) {
    return { error: validation.error.issues[0]?.message ?? "Invalid photo upload." };
  }

  const context = await getActionContext();

  if ("error" in context) {
    return { error: context.error };
  }

  let eventExists: boolean;

  try {
    eventExists = await ownsEvent(
      context.supabase,
      validation.data.eventId,
      context.photographer.id,
    );
  } catch (error) {
    console.error("Photo finalization event check failed.", error);
    return { error: "We could not verify this event. Please retry the upload." };
  }

  if (!eventExists) {
    return { error: "This event was not found or is no longer available to you." };
  }

  const { data: existingPhoto, error: existingPhotoError } = await context.supabase
    .from("photos")
    .select("id")
    .eq("id", validation.data.photoId)
    .eq("event_id", validation.data.eventId)
    .eq("photographer_id", context.photographer.id)
    .maybeSingle();

  if (existingPhotoError) {
    console.error("Existing photo lookup failed.", {
      code: existingPhotoError.code,
    });
    return { error: "We could not verify whether this photo was already added." };
  }

  if (existingPhoto) {
    return { success: "Photograph uploaded." };
  }

  const paths = getPhotoPaths(
    context.photographer.id,
    validation.data.eventId,
    validation.data.photoId,
    validation.data.fileType,
  );
  const originalError = await verifyStoredImage(
    context.supabase,
    paths.originalPath,
    validation.data.fileType,
    validation.data.fileSize,
    MAX_PHOTO_BYTES,
  );
  const previewError =
    originalError ??
    (await verifyStoredImage(
      context.supabase,
      paths.previewPath,
      "image/webp",
      undefined,
      MAX_PREVIEW_BYTES,
    ));

  if (previewError) {
    const removed = await removeUploadedObjects(context.supabase, [
      paths.originalPath,
      paths.previewPath,
    ]);

    return {
      error: removed
        ? previewError
        : `${previewError} Temporary storage cleanup also failed; please contact support.`,
    };
  }

  const { error: insertError } = await context.supabase.from("photos").insert({
    id: validation.data.photoId,
    photographer_id: context.photographer.id,
    event_id: validation.data.eventId,
    original_path: paths.originalPath,
    preview_path: paths.previewPath,
    price_paise: validation.data.pricePaise,
    is_visible: true,
  });

  if (insertError) {
    const { data: concurrentlySavedPhoto } = await context.supabase
      .from("photos")
      .select("id")
      .eq("id", validation.data.photoId)
      .eq("event_id", validation.data.eventId)
      .eq("photographer_id", context.photographer.id)
      .maybeSingle();

    if (concurrentlySavedPhoto) {
      return { success: "Photograph uploaded." };
    }

    console.error("Photo record creation failed.", { code: insertError.code });
    const removed = await removeUploadedObjects(context.supabase, [
      paths.originalPath,
      paths.previewPath,
    ]);

    return {
      error: removed
        ? "The image was uploaded, but its details could not be saved."
        : "The image could not be saved and temporary storage cleanup failed; please contact support.",
    };
  }

  revalidatePhotoPaths(validation.data.eventId);
  return { success: "Photograph uploaded." };
}

export async function updatePhotoDetailsAction(
  _previousState: PhotoActionState,
  formData: FormData,
): Promise<PhotoActionState> {
  const validation = photoUpdateSchema.safeParse({
    eventId: formData.get("eventId"),
    photoId: formData.get("photoId"),
    priceRupees: formData.get("priceRupees"),
    isVisible: formData.get("isVisible"),
  });

  if (!validation.success) {
    return { error: validation.error.issues[0]?.message ?? "Check the photo details." };
  }

  const context = await getActionContext();

  if ("error" in context) {
    return { error: context.error };
  }

  const { data, error } = await context.supabase
    .from("photos")
    .update({
      price_paise: validation.data.priceRupees,
      is_visible: validation.data.isVisible,
    })
    .eq("id", validation.data.photoId)
    .eq("event_id", validation.data.eventId)
    .eq("photographer_id", context.photographer.id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Photo update failed.", { code: error.code });
    return { error: "We could not update this photograph. Please try again." };
  }

  if (!data) {
    return { error: "This photograph was not found or is no longer available to you." };
  }

  revalidatePhotoPaths(validation.data.eventId);
  return { success: "Photo details saved." };
}

export async function deletePhotoAction(
  _previousState: PhotoActionState,
  formData: FormData,
): Promise<PhotoActionState> {
  const validation = photoDeleteSchema.safeParse({
    eventId: formData.get("eventId"),
    photoId: formData.get("photoId"),
  });

  if (!validation.success) {
    return { error: "Invalid photograph identifier." };
  }

  const context = await getActionContext();

  if ("error" in context) {
    return { error: context.error };
  }

  const { data: photo, error: photoError } = await context.supabase
    .from("photos")
    .select("id, original_path, preview_path")
    .eq("id", validation.data.photoId)
    .eq("event_id", validation.data.eventId)
    .eq("photographer_id", context.photographer.id)
    .maybeSingle();

  if (photoError) {
    console.error("Photo lookup before deletion failed.", { code: photoError.code });
    return { error: "We could not verify this photograph. Please try again." };
  }

  if (!photo) {
    return { error: "This photograph was not found or is no longer available to you." };
  }

  const { data: deletedPhoto, error: deleteError } = await context.supabase
    .from("photos")
    .delete()
    .eq("id", photo.id)
    .eq("event_id", validation.data.eventId)
    .eq("photographer_id", context.photographer.id)
    .select("id")
    .maybeSingle();

  if (deleteError) {
    console.error("Photo deletion failed.", { code: deleteError.code });
    return {
      error:
        deleteError.code === "23503"
          ? "This photograph is referenced by a payment or purchase and cannot be deleted."
          : "We could not delete this photograph. Please try again.",
    };
  }

  if (!deletedPhoto) {
    return { error: "This photograph was not found or is no longer available to you." };
  }

  const paths = [photo.original_path, photo.preview_path].filter(
    (path): path is string => path !== null,
  );
  const removed = await removeUploadedObjects(context.supabase, paths);
  revalidatePhotoPaths(validation.data.eventId);

  if (!removed) {
    redirect(
      `/dashboard/events/${validation.data.eventId}/photos?storageCleanup=failed`,
    );
  }

  return { success: "Photograph deleted." };
}

export async function discardPhotoUploadAction(input: unknown): Promise<void> {
  const validation = photoUploadCleanupSchema.safeParse(input);

  if (!validation.success) {
    throw new Error("Invalid temporary photo upload.");
  }

  const context = await getActionContext();

  if ("error" in context) {
    throw new Error(context.error);
  }

  const { data: existingPhoto, error: existingPhotoError } = await context.supabase
    .from("photos")
    .select("id")
    .eq("id", validation.data.photoId)
    .eq("event_id", validation.data.eventId)
    .eq("photographer_id", context.photographer.id)
    .maybeSingle();

  if (existingPhotoError) {
    console.error("Temporary photo cleanup check failed.", {
      code: existingPhotoError.code,
    });
    throw new Error("Could not verify temporary photo cleanup.");
  }

  if (existingPhoto) {
    return;
  }

  const paths = getPhotoPaths(
    context.photographer.id,
    validation.data.eventId,
    validation.data.photoId,
    validation.data.fileType,
  );
  const removed = await removeUploadedObjects(context.supabase, [
    paths.originalPath,
    paths.previewPath,
  ]);

  if (!removed) {
    throw new Error("Temporary photo object cleanup failed.");
  }
}

function revalidatePhotoPaths(eventId: string) {
  revalidatePath(`/dashboard/events/${eventId}/photos`);
  revalidatePath("/dashboard/events");
  revalidatePath("/dashboard");
}
