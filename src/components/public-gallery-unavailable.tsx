import Link from "next/link";
import { ArrowLeft, Images } from "lucide-react";

export function PublicGalleryUnavailable() {
  return (
    <main className="public-gallery-message">
      <Link className="public-gallery-brand" href="/">
        Celebrare
      </Link>
      <section>
        <span className="empty-state-icon">
          <Images aria-hidden="true" size={20} />
        </span>
        <h1>Gallery temporarily unavailable</h1>
        <p>Please try again later or contact the photographer.</p>
        <Link className="button button-quiet" href="/">
          <ArrowLeft aria-hidden="true" size={14} /> Back to Celebrare
        </Link>
      </section>
    </main>
  );
}
