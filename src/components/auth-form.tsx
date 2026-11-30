"use client";

import Link from "next/link";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { loginSchema, registerSchema } from "@/lib/validations/auth";

type AuthFormProps = {
  mode: "login" | "register";
};

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const isRegister = mode === "register";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");
    const fullName = String(formData.get("fullName") ?? "");
    const upiId = String(formData.get("upiId") ?? "");
    const validation = isRegister
      ? registerSchema.safeParse({ fullName, email, upiId, password })
      : loginSchema.safeParse({ email, password });

    if (!validation.success) {
      setErrorMessage(validation.error.issues[0]?.message ?? "Check your details.");
      return;
    }

    setIsSubmitting(true);

    try {
      const supabase = createClient();

      if (isRegister) {
        const { data, error } = await supabase.auth.signUp({
          email: validation.data.email,
          password: validation.data.password,
          options: {
            data: {
              full_name:
                "fullName" in validation.data
                  ? validation.data.fullName
                  : fullName.trim(),
              upi_id:
                "upiId" in validation.data
                  ? validation.data.upiId
                  : upiId.trim(),
            },
          },
        });

        if (error) {
          throw error;
        }

        if (data.session) {
          toast.success("Your Celebrare account is ready.");
          router.replace("/dashboard");
          router.refresh();
          return;
        }

        setSuccessMessage(
          "Account created. Check your email to confirm your address, then log in.",
        );
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: validation.data.email,
        password: validation.data.password,
      });

      if (error) {
        throw error;
      }

      toast.success("Welcome back.");
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "We could not complete your request. Please try again.";
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="auth-card">
      <span className="eyebrow">{isRegister ? "YOUR NEXT CHAPTER" : "GOOD TO SEE YOU"}</span>
      <h2>{isRegister ? "Create your account" : "Welcome back"}</h2>
      <p className="auth-intro">
        {isRegister
          ? "Start sharing your work and getting paid directly."
          : "Log in to manage your galleries and events."}
      </p>
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {isRegister && (
          <div className="form-field">
            <label htmlFor="fullName">Your name</label>
            <input
              autoComplete="name"
              id="fullName"
              maxLength={80}
              name="fullName"
              placeholder="e.g. Ananya Sharma"
              required
            />
          </div>
        )}
        {isRegister && (
          <div className="form-field">
            <label htmlFor="upiId">Your UPI ID</label>
            <input
              autoComplete="off"
              id="upiId"
              maxLength={320}
              name="upiId"
              placeholder="name@bank"
              required
              spellCheck={false}
            />
          </div>
        )}
        <div className="form-field">
          <label htmlFor="email">Email address</label>
          <input
            autoComplete="email"
            id="email"
            inputMode="email"
            maxLength={254}
            name="email"
            placeholder="you@example.com"
            required
            type="email"
          />
        </div>
        <div className="form-field">
          <label htmlFor="password">Password</label>
          <input
            autoComplete={isRegister ? "new-password" : "current-password"}
            id="password"
            maxLength={128}
            minLength={isRegister ? 8 : 1}
            name="password"
            placeholder={isRegister ? "At least 8 characters" : "Enter your password"}
            required
            type="password"
          />
        </div>
        {!isRegister && (
          <div className="auth-form-meta">
            <Link href="/forgot-password">Forgot password?</Link>
          </div>
        )}
        {errorMessage && (
          <p className="form-error" role="alert">
            {errorMessage}
          </p>
        )}
        {successMessage && (
          <p className="form-success" role="status">
            {successMessage}
          </p>
        )}
        <button className="button button-dark" disabled={isSubmitting} type="submit">
          {isSubmitting ? (
            <>
              <LoaderCircle aria-hidden="true" className="animate-spin" size={16} />
              {isRegister ? "Creating account…" : "Logging in…"}
            </>
          ) : (
            <>
              {isRegister ? "Create account" : "Log in"}
              <ArrowRight aria-hidden="true" size={15} />
            </>
          )}
        </button>
      </form>
      <p className="auth-switch">
        {isRegister ? "Already have an account?" : "New to Celebrare?"}{" "}
        <Link href={isRegister ? "/login" : "/register"}>
          {isRegister ? "Log in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
