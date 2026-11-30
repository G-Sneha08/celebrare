"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, LoaderCircle } from "lucide-react";
import { useActionState } from "react";
import type { EventActionState } from "@/app/dashboard/events/actions";

type EventFormAction = (
  previousState: EventActionState,
  formData: FormData,
) => Promise<EventActionState>;

type EventFormProps = {
  action: EventFormAction;
  initialValues?: {
    id: string;
    name: string;
    description: string;
    eventDate: string;
    location: string;
  };
};

const initialState: EventActionState = {};

export function EventForm({ action, initialValues }: EventFormProps) {
  const [state, formAction, isPending] = useActionState(action, initialState);
  const isEditing = Boolean(initialValues);

  return (
    <form action={formAction} className="event-form">
      {initialValues && (
        <input name="eventId" type="hidden" value={initialValues.id} />
      )}
      <div className="event-form-field">
        <label htmlFor="eventName">Event name <span aria-hidden="true">*</span></label>
        <input
          autoComplete="off"
          defaultValue={initialValues?.name}
          id="eventName"
          maxLength={120}
          name="name"
          placeholder="e.g. Maya & Arjun’s wedding"
          required
        />
      </div>
      <div className="event-form-field">
        <label htmlFor="eventDescription">Description</label>
        <textarea
          defaultValue={initialValues?.description}
          id="eventDescription"
          maxLength={2000}
          name="description"
          placeholder="A short note about this event"
          rows={4}
        />
        <span className="event-form-hint">Up to 2,000 characters.</span>
      </div>
      <div className="event-form-grid">
        <div className="event-form-field">
          <label htmlFor="eventDate">Event date</label>
          <input
            defaultValue={initialValues?.eventDate}
            id="eventDate"
            name="eventDate"
            type="date"
          />
        </div>
        <div className="event-form-field">
          <label htmlFor="eventLocation">Location</label>
          <input
            defaultValue={initialValues?.location}
            id="eventLocation"
            maxLength={160}
            name="location"
            placeholder="City or venue"
          />
        </div>
      </div>
      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="event-form-actions">
        <Link className="button button-quiet" href="/dashboard/events">
          <ArrowLeft aria-hidden="true" size={15} /> Cancel
        </Link>
        <button className="button button-dark" disabled={isPending} type="submit">
          {isPending ? (
            <>
              <LoaderCircle aria-hidden="true" className="animate-spin" size={15} />
              Saving…
            </>
          ) : (
            <>
              {isEditing ? "Save changes" : "Create event"}
              <ArrowRight aria-hidden="true" size={15} />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
