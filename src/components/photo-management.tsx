import Link from "next/link";
import { ArrowLeft, Camera, MapPin } from "lucide-react";
import { PhotoCard } from "@/components/photo-card";
import { PhotoUploadForm } from "@/components/photo-upload-form";
import type { PhotographerPhoto } from "@/services/photos";

type PhotoManagementProps = {
  event: {
    id: string;
    name: string;
    eventDate: string | null;
    location: string | null;
  };
  photos: PhotographerPhoto[];
  storageCleanupWarning?: boolean;
};

export function PhotoManagement({
  event,
  photos,
  storageCleanupWarning = false,
}: PhotoManagementProps) {
  return (
    <main className="event-page photo-page">
      <header className="event-page-header">
        <Link className="event-back-link" href="/dashboard/events">
          <ArrowLeft aria-hidden="true" size={14} /> All events
        </Link>
        <div className="event-page-title-row">
          <div>
            <span className="eyebrow">EVENT PHOTOGRAPHS</span>
            <h1>{event.name}</h1>
            <p className="photo-event-meta">
              {event.eventDate && (
                <span>
                  {new Intl.DateTimeFormat("en-IN", {
                    dateStyle: "medium",
                    timeZone: "UTC",
                  }).format(new Date(`${event.eventDate}T00:00:00Z`))}
                </span>
              )}
              {event.location && (
                <span>
                  <MapPin aria-hidden="true" size={13} /> {event.location}
                </span>
              )}
            </p>
          </div>
          <Link className="button button-quiet" href="/dashboard/events">
            Back to events
          </Link>
        </div>
      </header>

      {storageCleanupWarning && (
        <p className="photo-storage-warning" role="alert">
          The photograph record was deleted, but private storage cleanup failed.
          Please contact support so the leftover file can be removed.
        </p>
      )}

      <PhotoUploadForm eventId={event.id} />

      <section aria-labelledby="photo-library-title" className="photo-library">
        <div className="photo-section-heading">
          <div>
            <span className="eyebrow">ORGANIZED BY EVENT</span>
            <h2 id="photo-library-title">Photographs</h2>
          </div>
          <span className="photo-count">{photos.length}</span>
        </div>
        {photos.length === 0 ? (
          <div className="photo-empty">
            <span className="empty-state-icon">
              <Camera aria-hidden="true" size={20} />
            </span>
            <h3>No photographs yet</h3>
            <p>Upload images to add them to this event.</p>
          </div>
        ) : (
          <div className="photo-grid">
            {photos.map((photo) => (
              <PhotoCard eventId={event.id} key={photo.id} photo={photo} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
