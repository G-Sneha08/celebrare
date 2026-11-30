import Link from "next/link";
import { ArrowLeft, Settings2 } from "lucide-react";

export function WorkspaceUnavailable() {
  return (
    <main className="auth-page">
      <section className="auth-main">
        <div className="not-configured">
          <span className="empty-state-icon">
            <Settings2 aria-hidden="true" size={20} />
          </span>
          <h1>Connect your workspace</h1>
          <p>
            Add your Supabase project URL and publishable key to
            <code> .env.local </code>
            to enable photographer accounts and event management.
          </p>
          <Link className="button button-dark" href="/">
            <ArrowLeft aria-hidden="true" size={15} /> Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
