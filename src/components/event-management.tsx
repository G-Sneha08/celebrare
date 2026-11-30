import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CalendarDays,
  MapPin,
  Plus,
} from "lucide-react";
import type { ReactNode } from "react";
import type { PhotographerEvent } from "@/services/events";
import { CopyEventUrl } from "@/components/copy-event-url";
import { EventCardActions } from "@/components/event-card-actions";

type EventManagementProps = {
  events: PhotographerEvent[];
  notice?: string;
};

function formatEventDate(value: string | null) {
  if (!value) {
    return "Date not set";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export function EventManagement({ events, notice }: EventManagementProps) {
  return (
    <main className="event-page">
      <header className="event-page-header">
        <Link className="event-back-link" href="/dashboard">
          <ArrowLeft aria-hidden="true" size={14} /> Dashboard
        </Link>
        <div className="event-page-title-row">
          <div>
            <span className="eyebrow">YOUR WORKSPACE</span>
            <h1>Events</h1>
            <p>Create and manage the events your galleries belong to.</p>
          </div>
          <Link className="button button-dark" href="/dashboard/events/new">
            <Plus aria-hidden="true" size={16} /> New event
          </Link>
        </div>
      </header>

      {notice && <p className="form-success event-notice" role="status">{notice}</p>}

      {events.length === 0 ? (
        <section className="event-empty">
          <span className="empty-state-icon">
            <CalendarDays aria-hidden="true" size={20} />
          </span>
          <h2>Your first event starts here</h2>
          <p>
            Create an event to organize your work, then add and price its
            photographs.
          </p>
          <Link className="button button-dark" href="/dashboard/events/new">
            Create your first event <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </section>
      ) : (
        <section aria-label="Your events" className="event-list">
          {events.map((event) => (
            <article className="event-card" key={event.id}>
              <div className="event-card-main">
                <div className="event-card-heading">
                  <h2>{event.name}</h2>
                  <span className={`event-status ${event.isActive ? "is-active" : "is-inactive"}`}>
                    <span aria-hidden="true" />
                    {event.isActive ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="event-card-meta">
                  <span>
                    <CalendarDays aria-hidden="true" size={13} />
                    {formatEventDate(event.eventDate)}
                  </span>
                  {event.location && (
                    <span>
                      <MapPin aria-hidden="true" size={13} />
                      {event.location}
                    </span>
                  )}
                </div>
                {event.description && <p className="event-card-description">{event.description}</p>}
                <div className="event-url-row">
                  <span className="event-url-label">Gallery URL</span>
                  <code>
                    <Link
                      aria-label={`Open public gallery for ${event.name}`}
                      href={`/events/${event.slug}`}
                    >
                      {`/events/${event.slug}`}
                    </Link>
                  </code>
                  <CopyEventUrl slug={event.slug} />
                </div>
                <p className="event-url-note">
                  Guests can browse visible photographs while this event is active.
                </p>
              </div>
              <div className="event-card-action-column">
                <Link
                  className="event-action-button photo-management-link"
                  href={`/dashboard/events/${event.id}/photos`}
                >
                  <Camera aria-hidden="true" size={13} /> Manage photos
                </Link>
                <EventCardActions
                  eventId={event.id}
                  isActive={event.isActive}
                />
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}

export function EventFormPageShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="event-page">
      <header className="event-page-header">
        <Link className="event-back-link" href="/dashboard/events">
          <ArrowLeft aria-hidden="true" size={14} /> All events
        </Link>
        <div className="event-page-title-row">
          <div>
            <span className="eyebrow">EVENT MANAGEMENT</span>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
        </div>
      </header>
      <section aria-label={title} className="event-form-panel">
        {children}
      </section>
    </main>
  );
}
