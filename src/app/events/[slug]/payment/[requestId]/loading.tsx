export default function GuestPaymentLoading() {
  return (
    <main aria-label="Loading payment request" className="guest-payment-page">
      <header className="public-gallery-header">
        <span className="public-gallery-brand">Celebrare</span>
      </header>
      <section aria-live="polite" className="guest-payment-loading">
        <span className="eyebrow">DIRECT UPI PAYMENT</span>
        <div className="gallery-loading-title" />
        <p>Preparing your secure payment request…</p>
      </section>
    </main>
  );
}
