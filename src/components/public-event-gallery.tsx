"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CalendarDays, Check, MapPin, ShoppingBag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import type { FormEvent } from "react";
import {
  createGuestPaymentRequestAction,
  prepareGuestCheckoutAction,
  type GuestCheckoutSummary,
} from "@/app/events/[slug]/actions";
import { formatPaiseAsRupees } from "@/lib/payments/upi";
import type {
  PublicGalleryEvent,
  PublicGalleryPhoto,
} from "@/services/public-gallery";

type PublicEventGalleryProps = {
  event: PublicGalleryEvent;
  photos: PublicGalleryPhoto[];
};

export function PublicEventGallery({
  event,
  photos,
}: PublicEventGalleryProps) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [guestEmail, setGuestEmail] = useState("");
  const [showSelection, setShowSelection] = useState(false);
  const [checkout, setCheckout] = useState<GuestCheckoutSummary | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const idempotencyKey = useRef<string | null>(null);
  const photosById = new Map(photos.map((photo) => [photo.id, photo]));
  const selectedPhotos = selectedIds.flatMap((id) => {
    const photo = photosById.get(id);
    return photo ? [photo] : [];
  });
  const selectedTotalPaise = selectedPhotos.reduce(
    (total, photo) => total + photo.pricePaise,
    0,
  );

  function togglePhoto(photoId: string) {
    idempotencyKey.current = null;
    setCheckout(null);
    setCheckoutError(null);
    setSelectedIds((current) =>
      current.includes(photoId)
        ? current.filter((id) => id !== photoId)
        : [...current, photoId],
    );
  }

  function changeEmail(value: string) {
    idempotencyKey.current = null;
    setGuestEmail(value);
    setCheckout(null);
    setCheckoutError(null);
  }

  function proceedToCheckout(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setCheckoutError(null);

    startTransition(async () => {
      const result = await prepareGuestCheckoutAction({
        eventSlug: event.slug,
        photoIds: selectedIds,
        guestEmail,
      });

      if ("error" in result) {
        setCheckoutError(result.error);
        setCheckout(null);
        return;
      }

      setCheckout(result.checkout);
    });
  }

  function createPaymentRequest() {
    if (!checkout) {
      return;
    }

    const requestIdempotencyKey =
      idempotencyKey.current ?? crypto.randomUUID();
    idempotencyKey.current = requestIdempotencyKey;

    startTransition(async () => {
      const result = await createGuestPaymentRequestAction({
        eventSlug: event.slug,
        photoIds: selectedIds,
        guestEmail,
        idempotencyKey: requestIdempotencyKey,
        quotedItems: checkout.items,
      });

      if ("error" in result) {
        setCheckoutError(result.error);
        if (result.requote) {
          setCheckout(null);
        }
        return;
      }

      router.push(result.paymentUrl);
    });
  }

  return (
    <main className="public-gallery-page">
      <header className="public-gallery-header">
        <Link className="public-gallery-brand" href="/">
          Celebrare
        </Link>
        <Link className="public-gallery-back" href="/">
          <ArrowLeft aria-hidden="true" size={14} /> Back to Celebrare
        </Link>
      </header>

      <section className="public-event-heading">
        <span className="eyebrow">A PRIVATE EVENT GALLERY</span>
        <h1>{event.name}</h1>
        {(event.eventDate || event.location) && (
          <div className="public-event-meta">
            {event.eventDate && (
              <span>
                <CalendarDays aria-hidden="true" size={14} />
                {formatEventDate(event.eventDate)}
              </span>
            )}
            {event.location && (
              <span>
                <MapPin aria-hidden="true" size={14} />
                {event.location}
              </span>
            )}
          </div>
        )}
        {event.description && (
          <p className="public-event-description">{event.description}</p>
        )}
      </section>

      <div className="public-gallery-layout">
        <section
          aria-label="Photographs available for purchase"
          className="public-photo-section"
        >
          <div className="public-photo-heading">
            <div>
              <span className="eyebrow">THE COLLECTION</span>
              <h2>Photographs</h2>
            </div>
            <span className="public-photo-count">
              {photos.length} {photos.length === 1 ? "photo" : "photos"}
            </span>
          </div>

          {photos.length === 0 ? (
            <div className="public-gallery-empty">
              <span className="empty-state-icon">
                <ShoppingBag aria-hidden="true" size={20} />
              </span>
              <h3>No photographs are available yet</h3>
              <p>Please check back later.</p>
            </div>
          ) : (
            <div className="public-photo-grid">
              {photos.map((photo, index) => {
                const isSelected = selectedIds.includes(photo.id);

                return (
                  <article className="public-photo-card" key={photo.id}>
                    <button
                      aria-label={`${isSelected ? "Remove" : "Select"} photograph ${index + 1}`}
                      aria-pressed={isSelected}
                      className={`public-photo-select ${isSelected ? "is-selected" : ""}`}
                      disabled={isPending}
                      onClick={() => togglePhoto(photo.id)}
                      type="button"
                    >
                      <Image
                        alt={`Preview of photograph ${index + 1}`}
                        className="public-photo-image"
                        fill
                        sizes="(max-width: 700px) 100vw, (max-width: 1000px) 50vw, 33vw"
                        src={photo.previewUrl}
                        unoptimized
                      />
                      <span className="public-photo-select-mark">
                        {isSelected && <Check aria-hidden="true" size={14} />}
                      </span>
                    </button>
                    <div className="public-photo-card-footer">
                      <span>Photograph {index + 1}</span>
                      <strong>{formatPrice(photo.pricePaise)}</strong>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside aria-labelledby="guest-cart-title" className="guest-cart">
          <div className="guest-cart-heading">
            <span className="guest-cart-icon">
              <ShoppingBag aria-hidden="true" size={16} />
            </span>
            <div>
              <h2 id="guest-cart-title">Your selection</h2>
              <p>
                {selectedIds.length}{" "}
                {selectedIds.length === 1 ? "photograph" : "photographs"}
              </p>
            </div>
          </div>

          <button
            className="guest-cart-view"
            disabled={selectedIds.length === 0}
            onClick={() => setShowSelection((current) => !current)}
            type="button"
          >
            {showSelection ? "Hide selected photographs" : "View selected photographs"}
          </button>

          {showSelection && (
            <div className="guest-cart-items">
              {selectedPhotos.length === 0 ? (
                <p className="guest-cart-empty">Your selection is empty.</p>
              ) : (
                selectedPhotos.map((photo) => {
                  const position = photos.findIndex((item) => item.id === photo.id);

                  return (
                    <div className="guest-cart-item" key={photo.id}>
                      <Image
                        alt={`Selected photograph ${position + 1}`}
                        className="guest-cart-thumbnail"
                        height={54}
                        src={photo.previewUrl}
                        unoptimized
                        width={70}
                      />
                      <span>Photograph {position + 1}</span>
                      <strong>{formatPrice(photo.pricePaise)}</strong>
                      <button
                        aria-label={`Remove photograph ${position + 1}`}
                        disabled={isPending}
                        onClick={() => togglePhoto(photo.id)}
                        type="button"
                      >
                        Remove
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          <div className="guest-cart-total">
            <span>Estimated total</span>
            <strong>{formatPrice(selectedTotalPaise)}</strong>
          </div>

          <form className="guest-checkout-form" onSubmit={proceedToCheckout}>
            <label htmlFor="guestEmail">Email address</label>
            <input
              autoComplete="email"
              disabled={isPending}
              id="guestEmail"
              maxLength={254}
              onChange={(event) => changeEmail(event.currentTarget.value)}
              placeholder="you@example.com"
              required
              type="email"
              value={guestEmail}
            />
            <button
              className="button button-dark"
              disabled={isPending || selectedIds.length === 0}
              type="submit"
            >
              {isPending
                ? "Verifying selection…"
                : checkout
                  ? "Recheck current prices"
                  : "Review current prices"}
            </button>
          </form>

          {checkoutError && (
            <p className="guest-checkout-error" role="alert">
              {checkoutError}
            </p>
          )}

          {checkout && (
            <section
              aria-labelledby="checkout-review-title"
              className="checkout-review"
            >
              <h3 id="checkout-review-title">
                Review {checkout.eventName}
              </h3>
              <p>
                {checkout.items.length}{" "}
                {checkout.items.length === 1 ? "photograph" : "photographs"} for{" "}
                {checkout.guestEmail}
              </p>
              <ul>
                {checkout.items.map((item, index) => (
                  <li key={item.photoId}>
                    <span>Photograph {index + 1}</span>
                    <strong>{formatPrice(item.pricePaise)}</strong>
                  </li>
                ))}
              </ul>
              <div className="checkout-review-total">
                <span>Current total</span>
                <strong>{formatPrice(checkout.totalPaise)}</strong>
              </div>
              <p className="checkout-review-note">
                Prices are checked again when the payment request is created.
                Payment goes directly to the photographer with no payment
                gateway.
              </p>
              <button
                className="button button-dark guest-checkout-create"
                disabled={isPending}
                onClick={createPaymentRequest}
                type="button"
              >
                {isPending ? "Creating payment request…" : "Create 5-minute payment request"}
              </button>
              <button
                className="guest-cart-view"
                onClick={() => setCheckout(null)}
                type="button"
              >
                Edit selection
              </button>
            </section>
          )}

          <p className="guest-cart-note">
            UPI payments are sent directly to the photographer. Celebrare does
            not collect funds through a payment gateway.
          </p>
        </aside>
      </div>
    </main>
  );
}

function formatPrice(pricePaise: number): string {
  return formatPaiseAsRupees(pricePaise);
}

function formatEventDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}
