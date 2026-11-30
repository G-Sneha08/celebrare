"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  createPhotoUploadIntentAction,
  discardPhotoUploadAction,
  finalizePhotoUploadAction,
} from "@/app/dashboard/events/[eventId]/photos/actions";
import { createClient } from "@/lib/supabase/client";
import {
  MAX_PHOTO_BYTES,
  MAX_PREVIEW_BYTES,
  parsePriceToPaise,
  photoMimeSchema,
} from "@/lib/validations/photo";

const PREVIEW_TYPE = "image/webp";
const PREVIEW_MAX_EDGE = 1600;

type PhotoDraft = {
  id: string;
  file: File;
  previewUrl: string;
  priceRupees: string;
  error?: string;
};

type UploadProgress = {
  completed: number;
  total: number;
  currentName: string;
  stage: string;
  currentPercent: number | null;
};

type PhotoUploadFormProps = {
  eventId: string;
};

export function PhotoUploadForm({ eventId }: PhotoUploadFormProps) {
  const [drafts, setDrafts] = useState<PhotoDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const objectUrls = useRef(new Set<string>());

  useEffect(
    () => () => {
      for (const url of objectUrls.current) {
        URL.revokeObjectURL(url);
      }
    },
    [],
  );

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    setSelectionError(null);
    setUploadNotice(null);
    const files = Array.from(event.currentTarget.files ?? []);
    const accepted: PhotoDraft[] = [];
    const rejected: string[] = [];

    for (const file of files) {
      if (!photoMimeSchema.safeParse(file.type).success) {
        rejected.push(`${file.name}: use JPEG, PNG, WebP, or AVIF.`);
        continue;
      }

      if (file.size < 1 || file.size > MAX_PHOTO_BYTES) {
        rejected.push(`${file.name}: the maximum file size is 50 MB.`);
        continue;
      }

      const previewUrl = URL.createObjectURL(file);
      objectUrls.current.add(previewUrl);
      accepted.push({
        id: crypto.randomUUID(),
        file,
        previewUrl,
        priceRupees: "",
      });
    }

    if (rejected.length > 0) {
      setSelectionError(rejected.join(" "));
    }

    if (accepted.length > 0) {
      setDrafts((current) => [...current, ...accepted]);
    }

    event.currentTarget.value = "";
  }

  function updatePrice(id: string, priceRupees: string) {
    setDrafts((current) =>
      current.map((draft) =>
        draft.id === id ? { ...draft, priceRupees, error: undefined } : draft,
      ),
    );
  }

  function removeDraft(id: string) {
    const removed = drafts.find((draft) => draft.id === id);

    if (removed) {
      URL.revokeObjectURL(removed.previewUrl);
      objectUrls.current.delete(removed.previewUrl);
    }

    setDrafts((current) => current.filter((draft) => draft.id !== id));
  }

  async function uploadDrafts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUploadNotice(null);
    setSelectionError(null);

    const invalidDrafts = new Set(
      drafts
        .filter((draft) => parsePriceToPaise(draft.priceRupees) === null)
        .map((draft) => draft.id),
    );

    if (invalidDrafts.size > 0) {
      setDrafts((current) =>
        current.map((draft) =>
          invalidDrafts.has(draft.id)
            ? { ...draft, error: "Enter a valid price greater than ₹0.00." }
            : draft,
        ),
      );
      return;
    }

    if (drafts.length === 0) {
      setSelectionError("Choose at least one photograph to upload.");
      return;
    }

    setUploading(true);
    setProgress({
      completed: 0,
      total: drafts.length,
      currentName: drafts[0].file.name,
      stage: "Preparing preview",
      currentPercent: null,
    });

    let completed = 0;
    const failedDraftIds = new Set<string>();

    for (const [index, draft] of drafts.entries()) {
      let uploadIntent: Awaited<
        ReturnType<typeof createPhotoUploadIntentAction>
      >["upload"];

      setProgress({
        completed,
        total: drafts.length,
        currentName: draft.file.name,
        stage: "Preparing preview",
        currentPercent: null,
      });

      try {
        const previewBlob = await createWebpPreview(draft.file);
        const pricePaise = parsePriceToPaise(draft.priceRupees);

        if (pricePaise === null) {
          throw new Error("Enter a valid price greater than ₹0.00.");
        }

        const intentResult = await createPhotoUploadIntentAction({
          eventId,
          fileType: draft.file.type,
          fileSize: draft.file.size,
          pricePaise,
        });

        if (intentResult.error || !intentResult.upload) {
          throw new Error(intentResult.error ?? "Could not prepare this upload.");
        }

        uploadIntent = intentResult.upload;
        const supabase = createClient();
        const apiKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession();

        if (sessionError || !sessionData.session || !apiKey) {
          throw new Error("Your session expired. Sign in again before uploading.");
        }

        setProgress({
          completed,
          total: drafts.length,
          currentName: draft.file.name,
          stage: "Uploading original",
          currentPercent: 0,
        });

        await uploadWithProgress(
          uploadIntent.originalSignedUrl,
          draft.file,
          sessionData.session.access_token,
          apiKey,
          (currentPercent) =>
            setProgress({
              completed,
              total: drafts.length,
              currentName: draft.file.name,
              stage: "Uploading original",
              currentPercent,
            }),
        );

        setProgress({
          completed,
          total: drafts.length,
          currentName: draft.file.name,
          stage: "Uploading private preview",
          currentPercent: 0,
        });

        await uploadWithProgress(
          uploadIntent.previewSignedUrl,
          previewBlob,
          sessionData.session.access_token,
          apiKey,
          (currentPercent) =>
            setProgress({
              completed,
              total: drafts.length,
              currentName: draft.file.name,
              stage: "Uploading private preview",
              currentPercent,
            }),
        );

        setProgress({
          completed,
          total: drafts.length,
          currentName: draft.file.name,
          stage: "Verifying and saving",
          currentPercent: null,
        });

        const result = await finalizePhotoUploadAction({
          eventId,
          photoId: uploadIntent.photoId,
          fileType: draft.file.type,
          fileSize: draft.file.size,
          pricePaise,
        });

        if (result.error) {
          throw new Error(result.error);
        }

        completed += 1;
        URL.revokeObjectURL(draft.previewUrl);
        objectUrls.current.delete(draft.previewUrl);
      } catch (error) {
        let cleanupFailed = false;

        if (uploadIntent) {
          try {
            await discardPhotoUploadAction({
              eventId,
              photoId: uploadIntent.photoId,
              fileType: draft.file.type,
            });
          } catch (cleanupError) {
            console.error("Temporary photo upload cleanup failed.", cleanupError);
            cleanupFailed = true;
          }
        }

        failedDraftIds.add(draft.id);
        setDrafts((current) =>
          current.map((item) =>
            item.id === draft.id
              ? {
                  ...item,
                  error:
                    cleanupFailed
                      ? "Upload failed and temporary storage cleanup also failed. Please contact support."
                      : error instanceof Error
                      ? error.message
                      : "The upload failed. Please try again.",
                }
              : item,
          ),
        );
      }

      setProgress({
        completed,
        total: drafts.length,
        currentName: drafts[index + 1]?.file.name ?? "",
        stage: index + 1 < drafts.length ? "Preparing preview" : "Complete",
        currentPercent: null,
      });
    }

    setDrafts((current) =>
      current.filter((draft) => failedDraftIds.has(draft.id)),
    );
    setUploadNotice(
      failedDraftIds.size === 0
        ? `Uploaded ${completed} photograph${completed === 1 ? "" : "s"}.`
        : `Uploaded ${completed} of ${drafts.length}. Correct the errors and retry the remaining files.`,
    );
    setUploading(false);
  }

  return (
    <section aria-labelledby="photo-upload-title" className="photo-upload-panel">
      <div className="photo-section-heading">
        <div>
          <span className="eyebrow">ADD TO THIS EVENT</span>
          <h2 id="photo-upload-title">Upload photographs</h2>
        </div>
      </div>
      <p className="photo-upload-description">
        Select multiple images, set each price, and upload. Originals and
        previews are stored privately.
      </p>

      <form className="photo-upload-form" onSubmit={uploadDrafts}>
        <label className="photo-file-picker">
          <span>Select photographs</span>
          <input
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={uploading}
            multiple
            onChange={addFiles}
            type="file"
          />
          <small>JPEG, PNG, WebP, or AVIF · up to 50 MB each</small>
        </label>

        {selectionError && (
          <p className="photo-error" role="alert">
            {selectionError}
          </p>
        )}

        {drafts.length > 0 && (
          <div className="photo-draft-list">
            {drafts.map((draft) => (
              <article className="photo-draft" key={draft.id}>
                <Image
                  alt={`Preview of ${draft.file.name}`}
                  className="photo-draft-image"
                  height={100}
                  src={draft.previewUrl}
                  unoptimized
                  width={130}
                />
                <div className="photo-draft-details">
                  <strong title={draft.file.name}>{draft.file.name}</strong>
                  <span>{formatBytes(draft.file.size)}</span>
                  <label>
                    Price (₹)
                    <input
                      disabled={uploading}
                      inputMode="decimal"
                      max="21474836.47"
                      min="0.01"
                      onChange={(event) =>
                        updatePrice(draft.id, event.currentTarget.value)
                      }
                      placeholder="e.g. 250.00"
                      required
                      step="0.01"
                      type="number"
                      value={draft.priceRupees}
                    />
                  </label>
                  {draft.error && (
                    <span className="photo-error" role="alert">
                      {draft.error}
                    </span>
                  )}
                </div>
                <button
                  aria-label={`Remove ${draft.file.name} from upload`}
                  className="photo-remove-draft"
                  disabled={uploading}
                  onClick={() => removeDraft(draft.id)}
                  type="button"
                >
                  Remove
                </button>
              </article>
            ))}
          </div>
        )}

        {progress && (
          <div aria-live="polite" className="photo-upload-progress">
            <div className="photo-progress-label">
              <span>
                {progress.completed} of {progress.total} uploaded
              </span>
              <span>{progress.stage}</span>
            </div>
            {progress.currentPercent === null ? (
              <progress
                aria-label="Photograph upload progress"
                max={progress.total}
                value={progress.completed}
              />
            ) : (
              <progress
                aria-label={`Current image upload progress: ${progress.currentPercent}%`}
                max={100}
                value={progress.currentPercent}
              />
            )}
            {uploading && progress.currentName && (
              <small>
                {progress.currentName} — {progress.stage}
              </small>
            )}
          </div>
        )}

        {uploadNotice && (
          <p className="photo-upload-notice" role="status">
            {uploadNotice}
          </p>
        )}

        <button
          className="button button-dark photo-upload-submit"
          disabled={uploading || drafts.length === 0}
          type="submit"
        >
          {uploading
            ? "Uploading…"
            : drafts.length > 0
              ? `Upload ${drafts.length} photograph${drafts.length === 1 ? "" : "s"}`
              : "Choose photographs"}
        </button>
      </form>
    </section>
  );
}

async function createWebpPreview(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);

  try {
    if (bitmap.width < 1 || bitmap.height < 1) {
      throw new Error("This image has invalid dimensions.");
    }

    const scale = Math.min(
      1,
      PREVIEW_MAX_EDGE / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Your browser could not prepare a private image preview.");
    }

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const preview = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, PREVIEW_TYPE, 0.82),
    );

    if (!preview || preview.type !== PREVIEW_TYPE) {
      throw new Error("Your browser could not encode a WebP preview.");
    }

    if (preview.size > MAX_PREVIEW_BYTES) {
      throw new Error("The generated preview is too large. Try a smaller image.");
    }

    return preview;
  } finally {
    bitmap.close();
  }
}

function uploadWithProgress(
  signedUrl: string,
  file: Blob,
  accessToken: string,
  apiKey: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const body = new FormData();

    body.append("cacheControl", "3600");
    body.append("", file);

    request.open("PUT", signedUrl);
    request.setRequestHeader("apikey", apiKey);
    request.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    request.setRequestHeader("x-upsert", "false");
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
      } else {
        reject(
          new Error(
            `Secure storage rejected the upload (status ${request.status}).`,
          ),
        );
      }
    });
    request.addEventListener("error", () => {
      reject(new Error("A network error interrupted the secure photo upload."));
    });
    request.addEventListener("abort", () => {
      reject(new Error("The secure photo upload was interrupted."));
    });
    request.send(body);
  });
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
