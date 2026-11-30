"use client";

import { useActionState } from "react";
import type { FormEvent } from "react";
import {
  deleteEventAction,
  setEventStatusAction,
} from "@/app/dashboard/events/actions";
import type { EventActionState } from "@/app/dashboard/events/actions";

type EventCardActionsProps = {
  eventId: string;
  isActive: boolean;
};

const initialState: EventActionState = {};

export function EventCardActions({ eventId, isActive }: EventCardActionsProps) {
  const [statusState, setStatusAction, isStatusPending] = useActionState(
    setEventStatusAction,
    initialState,
  );
  const [deleteState, deleteAction, isDeletePending] = useActionState(
    deleteEventAction,
    initialState,
  );

  function confirmDelete(event: FormEvent<HTMLFormElement>) {
    if (
      !window.confirm(
        "Delete this event? Requests without purchase or transaction history may also be removed. Events with photos or purchase/transaction history cannot be deleted.",
      )
    ) {
      event.preventDefault();
    }
  }

  return (
    <div className="event-card-actions">
      <form action={setStatusAction} className="event-action-form">
        <input name="eventId" type="hidden" value={eventId} />
        <input name="isActive" type="hidden" value={String(!isActive)} />
        <button
          className="event-action-button"
          disabled={isStatusPending}
          type="submit"
        >
          {isStatusPending
            ? "Saving…"
            : isActive
              ? "Deactivate"
              : "Activate"}
        </button>
      </form>
      <a
        className="event-action-button"
        href={`/dashboard/events/${eventId}/edit`}
      >
        Edit
      </a>
      <form
        action={deleteAction}
        className="event-action-form"
        onSubmit={confirmDelete}
      >
        <input name="eventId" type="hidden" value={eventId} />
        <button
          className="event-action-button event-action-danger"
          disabled={isDeletePending}
          type="submit"
        >
          {isDeletePending ? "Deleting…" : "Delete"}
        </button>
      </form>
      {(statusState.error || deleteState.error) && (
        <span className="event-action-error" role="alert">
          {statusState.error ?? deleteState.error}
        </span>
      )}
    </div>
  );
}
