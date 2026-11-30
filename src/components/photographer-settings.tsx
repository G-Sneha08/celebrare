"use client";

import { useActionState } from "react";
import { ArrowLeft, ArrowRight, LoaderCircle } from "lucide-react";
import Link from "next/link";
import type { SettingsActionState } from "@/app/dashboard/settings/actions";

type SettingsAction = (
  previousState: SettingsActionState,
  formData: FormData,
) => Promise<SettingsActionState>;

type PhotographerSettingsProps = {
  name: string;
  email: string;
  upiId: string | null;
  bankSenderAllowlist: string[];
  incomingEmailAddress: string | null;
  incomingEmailAlias: string;
  bankEmailDomainConfigured: boolean;
  workerAuthenticationConfigured: boolean;
};

const initialState: SettingsActionState = {};

function ActionMessage({ state }: { state: SettingsActionState }) {
  if (state.error) {
    return <p className="form-error" role="alert">{state.error}</p>;
  }

  if (state.success) {
    return <p className="form-success" role="status">{state.success}</p>;
  }

  return null;
}

export function PhotographerSettings({
  name,
  email,
  upiId,
  bankSenderAllowlist,
  incomingEmailAddress,
  incomingEmailAlias,
  bankEmailDomainConfigured,
  workerAuthenticationConfigured,
  updateProfileAction,
  requestEmailChangeAction,
}: PhotographerSettingsProps & {
  updateProfileAction: SettingsAction;
  requestEmailChangeAction: SettingsAction;
}) {
  const [profileState, profileAction, profilePending] = useActionState(
    updateProfileAction,
    initialState,
  );
  const [emailState, emailAction, emailPending] = useActionState(
    requestEmailChangeAction,
    initialState,
  );

  return (
    <main className="event-page settings-page">
      <header className="event-page-header">
        <Link className="event-back-link" href="/dashboard">
          <ArrowLeft aria-hidden="true" size={14} /> Dashboard
        </Link>
        <div className="event-page-title-row">
          <div>
            <span className="eyebrow">YOUR WORKSPACE</span>
            <h1>Settings</h1>
            <p>Manage your profile and review payment-verification configuration.</p>
          </div>
        </div>
      </header>

      <div className="settings-grid">
        <section aria-labelledby="profile-settings-title" className="settings-card">
          <div className="settings-card-heading">
            <div>
              <span className="eyebrow">PROFILE</span>
              <h2 id="profile-settings-title">Profile details</h2>
            </div>
          </div>
          <form action={profileAction} className="event-form">
            <div className="event-form-field">
              <label htmlFor="fullName">Photographer name</label>
              <input
                autoComplete="name"
                defaultValue={name}
                id="fullName"
                maxLength={80}
                name="fullName"
                required
              />
            </div>
            <div className="event-form-field">
              <label htmlFor="upiId">UPI ID</label>
              <input
                autoComplete="off"
                defaultValue={upiId ?? ""}
                id="upiId"
                maxLength={318}
                name="upiId"
                placeholder="name@bank"
              />
              <span className="event-form-hint">
                Guests use this ID to pay you directly.
              </span>
            </div>
            <ActionMessage state={profileState} />
            <div className="event-form-actions">
              <button
                className="button button-dark"
                disabled={profilePending}
                type="submit"
              >
                {profilePending ? (
                  <>
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={15} />
                    Saving…
                  </>
                ) : (
                  <>
                    Save profile <ArrowRight aria-hidden="true" size={15} />
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="settings-divider" />

          <form action={emailAction} className="event-form">
            <div>
              <h3 className="settings-subheading">Account email</h3>
              <p className="settings-description">
                Current email: <strong>{email}</strong>. Supabase will require
                confirmation before changing it.
              </p>
            </div>
            <div className="event-form-field">
              <label htmlFor="email">New email address</label>
              <input
                autoComplete="email"
                placeholder={email}
                id="email"
                maxLength={254}
                name="email"
                required
                type="email"
              />
            </div>
            <ActionMessage state={emailState} />
            <div className="event-form-actions">
              <button
                className="button button-dark"
                disabled={emailPending}
                type="submit"
              >
                {emailPending ? (
                  <>
                    <LoaderCircle aria-hidden="true" className="animate-spin" size={15} />
                    Sending…
                  </>
                ) : (
                  <>
                    Request email change <ArrowRight aria-hidden="true" size={15} />
                  </>
                )}
              </button>
            </div>
          </form>
        </section>

        <section aria-labelledby="bank-settings-title" className="settings-card">
          <div className="settings-card-heading">
            <div>
              <span className="eyebrow">PAYMENT VERIFICATION</span>
              <h2 id="bank-settings-title">Bank settings</h2>
            </div>
          </div>

          <div className="settings-config-list">
            <article className="settings-config-item">
              <span className="settings-config-label">Incoming email alias</span>
              <strong className="settings-monospace">
                {incomingEmailAddress ?? incomingEmailAlias}
              </strong>
              <span className={`settings-config-state ${bankEmailDomainConfigured ? "is-ready" : "is-incomplete"}`}>
                {bankEmailDomainConfigured ? "Domain configured" : "Domain not configured"}
              </span>
            </article>
            <article className="settings-config-item">
              <span className="settings-config-label">Webhook authentication</span>
              <strong>
                {workerAuthenticationConfigured ? "Server secret configured" : "Not configured"}
              </strong>
              <span className="settings-config-hint">
                Secret values are never displayed here.
              </span>
            </article>
            <article className="settings-config-item">
              <span className="settings-config-label">Configured bank sender allowlist</span>
              {bankSenderAllowlist.length === 0 ? (
                <strong>No sender addresses configured</strong>
              ) : (
                <ul className="settings-sender-list">
                  {bankSenderAllowlist.map((sender) => (
                    <li key={sender}>{sender}</li>
                  ))}
                </ul>
              )}
              <span className="settings-config-hint">
                Read-only. Sender addresses can be trusted only after external verification and approval.
              </span>
            </article>
          </div>

          <p className="settings-warning" role="note">
            Automatic bank matching is not active until a verified production
            bank-email adapter and approved sender addresses are configured.
            This page cannot add or approve senders.
          </p>
        </section>
      </div>
    </main>
  );
}
