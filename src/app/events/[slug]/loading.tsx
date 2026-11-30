export default function PublicEventLoading() {
  return (
    <main aria-label="Loading event gallery" className="public-gallery-page">
      <header className="public-gallery-header">
        <span className="public-gallery-brand">Celebrare</span>
      </header>
      <section aria-live="polite" className="public-gallery-loading">
        <span className="eyebrow">A PRIVATE EVENT GALLERY</span>
        <div className="gallery-loading-title" />
        <div className="gallery-loading-grid">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="gallery-loading-tile" key={index} />
          ))}
        </div>
        <p>Loading photographs…</p>
      </section>
    </main>
  );
}
