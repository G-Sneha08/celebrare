import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { AuthForm } from "@/components/auth-form";
import { PasswordRecoveryForm } from "@/components/password-recovery-form";

type AuthPageProps = {
  mode: "login" | "register" | "forgot" | "reset";
};

export function AuthPage({ mode }: AuthPageProps) {
  const isAuthForm = mode === "login" || mode === "register";

  return (
    <main className="auth-page">
      <aside className="auth-aside">
        <Link aria-label="Celebrare home" className="brand" href="/">
          <span className="brand-mark">
            <Sparkles aria-hidden="true" size={18} />
          </span>
          <span>celebrare</span>
        </Link>
        <div className="auth-aside-copy">
          <span className="eyebrow">YOUR WORK, YOUR WAY</span>
          <h1>
            Keep the
            <br />
            <em>moments</em> close.
          </h1>
          <p>
            Share a gallery guests love. When they choose their favorites,
            payment goes directly to your UPI account.
          </p>
        </div>
        <div className="auth-aside-note">
          <Check aria-hidden="true" size={15} />
          No marketplace commission. No payment middleman.
        </div>
      </aside>
      <section
        aria-label={
          mode === "register"
            ? "Create account"
            : mode === "login"
              ? "Log in"
              : "Password recovery"
        }
        className="auth-main"
      >
        <Link className="auth-back" href="/">
          Back to home
        </Link>
        {isAuthForm ? (
          <AuthForm mode={mode} />
        ) : (
          <PasswordRecoveryForm mode={mode} />
        )}
      </section>
    </main>
  );
}
