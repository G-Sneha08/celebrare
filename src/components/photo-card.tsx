"use client";

import Image from "next/image";
import { useActionState } from "react";
import type { FormEvent } from "react";
import {
  deletePhotoAction,
  updatePhotoDetailsAction,
  type PhotoActionState,
} from "@/app/dashboard/events/[eventId]/photos/actions";
import type { PhotographerPhoto } from "@/services/photos";

type PhotoCardProps = {
  eventId: string;
  photo: PhotographerPhoto;
};

const initialState: PhotoActionState = {};

export function PhotoCard({ eventId, photo }: PhotoCardProps) {
  const [updateState, updateAction, isUpdatePending] = useActionState(
    updatePhotoDetailsAction,
    initialState,
  );
  const [deleteState, deleteAction, isDeletePending] = useActionState(
    deletePhotoAction,
    initialState,
  );

  function confirmDelete(event: FormEvent<HTMLFormElement>) {
    if (
      !window.confirm(
        "Delete this photograph? Photos used by a payment request or purchase cannot be deleted.",
      )
    ) {
      event.preventDefault();
    }
  }

  return (
    <article className="photographer-photo-card">
      <div className="photo-card-image">
        {photo.previewUrl ? (
          <Image
            alt="Private preview of this photograph"
            className="photo-preview-image"
            fill
            sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 33vw"
            src={photo.previewUrl}
            unoptimized
          />
        ) : (
          <div className="photo-preview-unavailable">Preview unavailable</div>
        )}
        {!photo.isVisible && (
          <span className="photo-hidden-badge">Hidden from gallery</span>
        )}
      </div>

      <div className="photo-card-content">
        <form action={updateAction} className="photo-details-form">
          <input name="eventId" type="hidden" value={eventId} />
          <input name="photoId" type="hidden" value={photo.id} />
          <label>
            Price (₹)
            <input
              defaultValue={formatPriceInput(photo.pricePaise)}
              disabled={isUpdatePending}
              inputMode="decimal"
              max="21474836.47"
              min="0.01"
              name="priceRupees"
              required
              step="0.01"
              type="number"
            />
          </label>
          <label>
            Gallery visibility
            <select
              defaultValue={String(photo.isVisible)}
              disabled={isUpdatePending}
              name="isVisible"
            >
              <option value="true">Visible</option>
              <option value="false">Hidden</option>
            </select>
          </label>
          <button
            className="event-action-button"
            disabled={isUpdatePending}
            type="submit"
          >
            {isUpdatePending ? "Saving…" : "Save details"}
          </button>
        </form>

        {(updateState.error || deleteState.error) && (
          <p className="photo-card-feedback photo-error" role="alert">
            {updateState.error ?? deleteState.error}
          </p>
        )}
        {updateState.success && (
          <p className="photo-card-feedback photo-success" role="status">
            {updateState.success}
          </p>
        )}

        <form
          action={deleteAction}
          className="photo-delete-form"
          onSubmit={confirmDelete}
        >
          <input name="eventId" type="hidden" value={eventId} />
          <input name="photoId" type="hidden" value={photo.id} />
          <button
            className="event-action-button event-action-danger"
            disabled={isDeletePending}
            type="submit"
          >
            {isDeletePending ? "Deleting…" : "Delete photograph"}
          </button>
        </form>
      </div>
    </article>
  );
}

function formatPriceInput(pricePaise: number): string {
  return (pricePaise / 100).toFixed(2);
}
