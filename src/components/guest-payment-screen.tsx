"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  Clock3,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { refreshGuestPaymentStatusAction } from "@/app/events/[slug]/actions";
import { getPaymentRemainingMs } from "@/lib/payments/payment-status";
import { formatPaiseAsRupees } from "@/lib/payments/upi";
import type {
  GuestPaymentRequestWithItems,
  GuestPurchasedPhoto,
} from "@/services/guest-payment";
import type { PaymentRequestStatus } from "@/types/database";

type GuestPaymentScreenProps = GuestPaymentRequestWithItems & {
  purchasedPhotos: GuestPurchasedPhoto[];
  demoMode: boolean;
  upiUri: string | null;
  qrCodeDataUrl: string | null;
};

export function GuestPaymentScreen({
  request,
  items,
  purchasedPhotos,
  demoMode,
  upiUri,
  qrCodeDataUrl,
}: GuestPaymentScreenProps) {
  const router = useRouter();
  const [status, setStatus] = useState<PaymentRequestStatus>(request.status);
  const initialRemainingMs = getPaymentRemainingMs(
    request.expires_at,
    request.server_now,
  );
  const [remainingMs, setRemainingMs] = useState(initialRemainingMs);
  const [statusError, setStatusError] = useState<string | null>(null);
  const statusRef = useRef<PaymentRequestStatus>(request.status);
  const refreshInProgress = useRef(false);
  const deadline = useRef<number | null>(null);

  const refreshStatus = useCallback(() => {
    if (refreshInProgress.current || statusRef.current !== "PENDING") {
      return;
    }

    refreshInProgress.current = true;
    void refreshGuestPaymentStatusAction(request.request_id)
      .then((result) => {
        if ("error" in result) {
          setStatusError(result.error);
          return;
        }

        const nextStatus = result.status;
        statusRef.current = nextStatus;
        setStatus(nextStatus);
        setStatusError(null);
        if (nextStatus === "PAID") {
          router.refresh();
          return;
        }
        const nextRemainingMs = getPaymentRemainingMs(
          result.expiresAt,
          result.serverNow,
        );
        deadline.current = performance.now() + nextRemainingMs;
        setRemainingMs(nextRemainingMs);
      }, (error: unknown) => {
        console.error("Payment status request failed.", {
          message: error instanceof Error ? error.message : "Unknown error",
        });
        setStatusError("Payment status could not be refreshed. Please try again.");
      })
      .finally(() => {
        refreshInProgress.current = false;
      });
  }, [request.request_id, router]);

  useEffect(() => {
    deadline.current = performance.now() + initialRemainingMs;
    const timerId = window.setInterval(() => {
      if (deadline.current !== null) {
        setRemainingMs(Math.max(0, deadline.current - performance.now()));
      }
    }, 1000);
    const refreshId = window.setInterval(refreshStatus, 10_000);

    return () => {
      window.clearInterval(timerId);
      window.clearInterval(refreshId);
    };
  }, [initialRemainingMs, refreshStatus]);

  const isPending = status === "PENDING";
  const isPaid = status === "PAID";
  const canPay = isPending && remainingMs > 0 && upiUri !== null;

  return (
    <main className="guest-payment-page">
      <header className="public-gallery-header">
        <Link className="public-gallery-brand" href="/">
          Celebrare
        </Link>
        <Link
          className="public-gallery-back"
          href={`/events/${request.event_slug}`}
        >
          <ArrowLeft aria-hidden="true" size={14} /> Back to gallery
        </Link>
      </header>

      <section className="guest-payment-content">
        <div className="guest-payment-title">
          <span className="eyebrow">
            {demoMode ? "DEMO ONLY - NO REAL MONEY" : "DIRECT UPI PAYMENT"}
          </span>
          <h1>
            {isPaid
              ? "Payment successful"
              : demoMode
                ? "DEMO payment request"
                : "Complete your payment"}
          </h1>
          <p>
            {request.event_name} · {items.length}{" "}
            {items.length === 1 ? "photograph" : "photographs"}
          </p>
        </div>

        <div className="guest-payment-card">
          <div className={`payment-status payment-status-${status.toLowerCase()}`}>
            <span aria-hidden="true" />
            {formatStatus(status)}
          </div>

          {demoMode && (
            <div className="payment-security-note demo-payment-warning" role="note">
              <ShieldCheck aria-hidden="true" size={16} />
              <p>
                This is a development DEMO. Do not send money. Example UPI IDs
                such as demo1@upi and demo2@upi are fictional. Use the signed-in
                photographer’s Demo &amp; testing page to simulate verification.
              </p>
            </div>
          )}

          <div className="payment-amount">
            <span>{isPaid ? "Amount paid" : "Amount to pay"}</span>
            <strong>{formatPaiseAsRupees(request.amount_paise)}</strong>
          </div>

          <div className="payment-expiry">
            <Clock3 aria-hidden="true" size={15} />
            <span>
              {isPending && remainingMs > 0
                ? `Request expires in ${formatCountdown(remainingMs)}`
                : isPending
                  ? "Checking request expiry with the server…"
                  : isPaid
                    ? "Your payment has been verified."
                  : status === "EXPIRED"
                    ? "This payment request has expired."
                    : "This payment request is no longer pending."}
            </span>
          </div>

          {canPay && qrCodeDataUrl && (
            <div className="payment-methods">
              <div className="payment-qr-panel">
                <Image
                  alt="QR code for this photographer's UPI payment"
                  className="payment-qr-image"
                  height={260}
                  src={qrCodeDataUrl}
                  unoptimized
                  width={260}
                />
                <p>Scan with any UPI app</p>
              </div>

              <div className="payment-payee-panel">
                <span className="eyebrow">PAYING</span>
                <strong>{request.photographer_name}</strong>
                <span className="payment-upi-id">
                  {request.payee_upi_id}
                </span>
                <p>
                  Verify the payee and amount in your UPI app before approving.
                </p>
                <a
                  className="button button-dark payment-open-upi"
                  href={upiUri ?? undefined}
                  rel="noreferrer"
                >
                  Open a UPI app <ExternalLink aria-hidden="true" size={14} />
                </a>
              </div>
            </div>
          )}

          <dl className="payment-reference-list">
            <div>
              <dt>Payment reference</dt>
              <dd>{request.payment_reference}</dd>
            </div>
            <div>
              <dt>UPI transaction reference</dt>
              <dd>{request.transaction_reference}</dd>
            </div>
            <div>
              <dt>Expires at</dt>
              <dd>{formatExpiry(request.expires_at)}</dd>
            </div>
          </dl>

          {isPaid ? (
            <section
              aria-labelledby="purchased-photos-title"
              className="payment-success-section"
            >
              <div className="payment-success-message" role="status">
                <BadgeCheck aria-hidden="true" size={18} />
                <span>Your payment was verified. Your purchased photographs are ready.</span>
              </div>
              <h2 id="purchased-photos-title">Your photographs</h2>
              {purchasedPhotos.length === 0 ? (
                <p className="payment-download-pending">
                  Preparing your secure download links…
                </p>
              ) : (
                <div className="payment-purchased-grid">
                  {purchasedPhotos.map((photo, index) => (
                    <article
                      className="payment-purchased-card"
                      key={photo.photoId}
                    >
                      {photo.previewUrl ? (
                        <Image
                          alt={`Purchased photograph ${index + 1}`}
                          className="payment-purchased-image"
                          height={220}
                          src={photo.previewUrl}
                          unoptimized
                          width={320}
                        />
                      ) : (
                        <div
                          aria-label={`Preview unavailable for photograph ${index + 1}`}
                          className="payment-purchased-placeholder"
                        >
                          Preview unavailable
                        </div>
                      )}
                      <a
                        className="button button-dark payment-download-link"
                        href={photo.downloadUrl}
                        rel="noreferrer"
                      >
                        <Download aria-hidden="true" size={14} />
                        Download original
                      </a>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <>
              <div className="payment-items">
                <h2>Selected photographs</h2>
                <ul>
                  {items.map((item, index) => (
                    <li key={item.photoId}>
                      <span>Photograph {index + 1}</span>
                      <strong>{formatPaiseAsRupees(item.pricePaise)}</strong>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="payment-security-note">
                <ShieldCheck aria-hidden="true" size={16} />
                <p>
                  {isPending
                    ? "Your payment remains pending until a trusted bank notification confirms it. Returning from a UPI app or telling us you paid does not confirm payment."
                    : "Payment is not verified, so photograph downloads remain locked."}
                </p>
              </div>
            </>
          )}

          {statusError && (
            <p className="guest-checkout-error" role="alert">
              {statusError}
            </p>
          )}

          <button
            className="guest-payment-refresh"
            disabled={!isPending && !isPaid}
            onClick={isPaid ? () => router.refresh() : refreshStatus}
            type="button"
          >
            <RefreshCw aria-hidden="true" size={13} />
            {isPaid ? "Refresh download links" : "Refresh payment status"}
          </button>

          {!isPending && (
            <Link
              className="button button-quiet payment-return-gallery"
              href={`/events/${request.event_slug}`}
            >
              Return to the gallery
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}

function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatExpiry(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatStatus(value: PaymentRequestStatus): string {
  switch (value) {
    case "PENDING":
      return "Payment pending";
    case "EXPIRED":
      return "Request expired";
    case "PAID":
      return "Payment verified";
    case "REJECTED":
      return "Payment rejected";
    case "DUPLICATE":
      return "Duplicate payment";
    case "LATE_PAYMENT":
      return "Late payment";
    case "NEEDS_REVIEW":
      return "Payment under review";
  }
}
