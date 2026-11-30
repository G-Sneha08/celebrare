"use client";

import Link from "next/link";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import {
  passwordRecoverySchema,
  passwordUpdateSchema,
} from "@/lib/validations/auth";

type PasswordRecoveryFormProps = {
  mode: "forgot" | "reset";
};

export function PasswordRecoveryForm({ mode }: PasswordRecoveryFormProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(mode === "reset");
  const [hasRecoverySession, setHasRecoverySession] = useState(mode === "forgot");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    if (mode !== "reset") {
      return;
    }

    let active = true;

    async function verifyRecoverySession() {
      try {
        const { data, error } = await createClient().auth.getUser();

        if (error) {
          throw error;
        }

        if (active) {
          setHasRecoverySession(Boolean(data.user));
          if (!data.user) {
            setErrorMessage(
              "This password reset link is invalid or has expired. Request a new one to continue.",
            );
          }
        }
      } catch {
        if (active) {
          setErrorMessage(
            "Unable to verify this password reset link. Please request a new one and try again.",
          );
        }
      } finally {
        if (active) {
          setIsCheckingSession(false);
        }
      }
    }

    void verifyRecoverySession();

    return () => {
      active = false;
    };
  }, [mode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    const formData = new FormData(event.currentTarget);

    if (mode === "forgot") {
      const validation = passwordRecoverySchema.safeParse({
        email: String(formData.get("email") ?? ""),
      });

      if (!validation.success) {
        setErrorMessage(validation.error.issues[0]?.message ?? "Enter a valid email address.");
        return;
      }

      setIsSubmitting(true);

      try {
        const { error } = await createClient().auth.resetPasswordForEmail(
          validation.data.email,
          {
            redirectTo: `${window.location.origin}/reset-password`,
          },
        );

        if (error) {
          throw error;
        }

        setSuccessMessage(
          "If an account exists for that email, a password reset link is on its way.",
        );
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "We could not send a reset link. Please try again.";
        setErrorMessage(message);
        toast.error(message);
      } finally {
        setIsSubmitting(false);
      }

      return;
    }

    const validation = passwordUpdateSchema.safeParse({
      password: String(formData.get("password") ?? ""),
      confirmPassword: String(formData.get("confirmPassword") ?? ""),
    });

    if (!validation.success) {
      setErrorMessage(validation.error.issues[0]?.message ?? "Check your password.");
      return;
    }

    setIsSubmitting(true);

    try {
      const { error } = await createClient().auth.updateUser({
        password: validation.data.password,
      });

      if (error) {
        throw error;
      }

      toast.success("Your password has been updated.");
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "We could not update your password. Request a fresh reset link.";
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const isForgot = mode === "forgot";

  return (
    <div className="auth-card">
      <span className="eyebrow">{isForgot ? "ACCOUNT RECOVERY" : "SECURE YOUR ACCOUNT"}</span>
      <h2>{isForgot ? "Reset your password" : "Choose a new password"}</h2>
      <p className="auth-intro">
        {isForgot
          ? "Enter the email address on your account and we’ll send you a reset link."
          : "Choose a new password to get back to your photographer workspace."}
      </p>

      {isForgot ? (
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="form-field">
            <label htmlFor="recoveryEmail">Email address</label>
            <input
              autoComplete="email"
              id="recoveryEmail"
              inputMode="email"
              maxLength={254}
              name="email"
              placeholder="you@example.com"
              required
              type="email"
            />
          </div>
          {errorMessage && <p className="form-error" role="alert">{errorMessage}</p>}
          {successMessage && <p className="form-success" role="status">{successMessage}</p>}
          <button className="button button-dark" disabled={isSubmitting} type="submit">
            {isSubmitting ? (
              <>
                <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                Sending link…
              </>
            ) : (
              <>
                Send reset link <ArrowRight aria-hidden="true" size={15} />
              </>
            )}
          </button>
        </form>
      ) : (
        <>
          {isCheckingSession && (
            <p className="form-success" role="status">Verifying your password reset link…</p>
          )}
          {!isCheckingSession && !hasRecoverySession && errorMessage && (
            <p className="form-error" role="alert">{errorMessage}</p>
          )}
          {!isCheckingSession && hasRecoverySession && (
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="form-field">
                <label htmlFor="newPassword">New password</label>
                <input
                  autoComplete="new-password"
                  id="newPassword"
                  maxLength={128}
                  minLength={8}
                  name="password"
                  placeholder="At least 8 characters"
                  required
                  type="password"
                />
              </div>
              <div className="form-field">
                <label htmlFor="confirmPassword">Confirm new password</label>
                <input
                  autoComplete="new-password"
                  id="confirmPassword"
                  maxLength={128}
                  minLength={8}
                  name="confirmPassword"
                  placeholder="Enter your new password again"
                  required
                  type="password"
                />
              </div>
              {errorMessage && <p className="form-error" role="alert">{errorMessage}</p>}
              <button className="button button-dark" disabled={isSubmitting} type="submit">
                {isSubmitting ? (
                  <>
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
                    Updating password…
                  </>
                ) : (
                  <>
                    Update password <ArrowRight aria-hidden="true" size={15} />
                  </>
                )}
              </button>
            </form>
          )}
        </>
      )}

      <p className="auth-switch">
        Remember your password? <Link href="/login">Log in</Link>
      </p>
    </div>
  );
}
