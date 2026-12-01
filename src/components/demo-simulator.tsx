"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  FlaskConical,
  LoaderCircle,
  ShieldAlert,
} from "lucide-react";
import { useActionState, useState } from "react";
import type { DemoActionState } from "@/app/dashboard/demo/actions";
import type {
  DemoPaymentRequest,
  DemoSourceTransaction,
} from "@/services/demo-dashboard";
import type { PhotographerEvent } from "@/services/events";

type DemoAction = (
  previousState: DemoActionState,
  formData: FormData,
) => Promise<DemoActionState>;

type DemoSimulatorProps = {
  action: DemoAction;
  events: PhotographerEvent[];
  requests: DemoPaymentRequest[];
  sourceTransactions: DemoSourceTransaction[];
  photographerName: string;
  simulatorConfigured: boolean;
};

function formatAmount(amountPaise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(amountPaise / 100);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function canRunDemoScenario(request: DemoPaymentRequest) {
  return request.status === "PENDING" || request.status === "EXPIRED";
}

function DemoRequestCard({
  request,
  sourceTransactions,
  action,
}: {
  request: DemoPaymentRequest;
  sourceTransactions: DemoSourceTransaction[];
  action: DemoAction;
}) {
  const [state, formAction, isPending] = useActionState(action, {});
  const [scenario, setScenario] = useState("SUCCESSFUL_PAYMENT");
  const availableSources = sourceTransactions.filter(
    (transaction) => transaction.paymentRequestId !== request.id,
  );
  const canRun = canRunDemoScenario(request);

  return (
    <article className="demo-request-card">
      <div className="demo-request-heading">
        <div>
          <span className={`event-status ${canRun ? "is-active" : "is-inactive"}`}>
            <span aria-hidden="true" />
            {request.status.replaceAll("_", " ")}
          </span>
          <h3>{request.eventName}</h3>
          <p>
            Guest {request.guestEmail} · {formatAmount(request.amountPaise)}
          </p>
        </div>
        <span className="demo-label">DEMO</span>
      </div>
      <dl className="demo-request-details">
        <div><dt>Request ID</dt><dd>{request.id}</dd></div>
        <div><dt>Created</dt><dd>{formatDate(request.createdAt)}</dd></div>
        <div><dt>Expires</dt><dd>{formatDate(request.expiresAt)}</dd></div>
      </dl>

      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      {state.success && <p className="form-success" role="status">{state.success}</p>}

      {canRun ? (
        <form action={formAction} className="demo-scenario-form">
          <input name="requestId" type="hidden" value={request.id} />
          <label>
            Scenario
            <select
              name="scenario"
              onChange={(event) => setScenario(event.currentTarget.value)}
              value={scenario}
            >
              <option value="SUCCESSFUL_PAYMENT">Successful payment</option>
              <option value="UNTRUSTED_EMAIL">Unapproved sender</option>
              <option value="LATE_PAYMENT">Late payment</option>
              <option value="DUPLICATE_TRANSACTION">
                Duplicate a prior successful DEMO transaction
              </option>
            </select>
          </label>
          {scenario === "DUPLICATE_TRANSACTION" ? (
            <label>
              Prior successful DEMO transaction (for duplicate test)
              <select defaultValue="" name="sourceTransactionRecordId">
                <option value="">Choose a different guest’s successful transaction</option>
                {availableSources.map((transaction) => (
                  <option key={transaction.id} value={transaction.id}>
                    {transaction.transactionId} · {formatAmount(transaction.amountPaise)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <input
              name="sourceTransactionRecordId"
              type="hidden"
              value=""
            />
          )}
          <button
            className="button button-dark"
            disabled={isPending || !canRun}
            type="submit"
          >
            {isPending ? (
              <>
                <LoaderCircle aria-hidden="true" className="animate-spin" size={14} />
                Simulating…
              </>
            ) : (
              <>
                Run DEMO scenario <ArrowRight aria-hidden="true" size={14} />
              </>
            )}
          </button>
        </form>
      ) : (
        <p className="demo-request-locked">
          {request.status === "PAID"
            ? "This request is already paid. Choose another pending or expired request to run a scenario."
            : "Only pending or expired requests can be used as scenario targets."}
        </p>
      )}
    </article>
  );
}

export function DemoSimulator({
  action,
  events,
  requests,
  sourceTransactions,
  photographerName,
  simulatorConfigured,
}: DemoSimulatorProps) {
  const orderedRequests = [...requests].sort(
    (left, right) =>
      Number(canRunDemoScenario(right)) - Number(canRunDemoScenario(left)),
  );

  return (
    <main className="event-page demo-page">
      <header className="event-page-header">
        <Link className="event-back-link" href="/dashboard">
          <ArrowLeft aria-hidden="true" size={14} /> Dashboard
        </Link>
        <div className="event-page-title-row">
          <div>
            <span className="eyebrow">DEVELOPMENT TOOL</span>
            <h1>DEMO payment simulator</h1>
            <p>Run the four payment-verification scenarios for {photographerName}.</p>
          </div>
        </div>
      </header>

      <section aria-label="Demo safety notice" className="demo-safety-notice">
        <ShieldAlert aria-hidden="true" size={18} />
        <div>
          <strong>DEMO ONLY — never send real money.</strong>
          <p>
            Example UPI IDs are fictional. No UPI app or bank is contacted.
            The server creates clearly labelled test notifications and sends
            them through the same payment matcher used by the Cloudflare Worker.
          </p>
        </div>
      </section>

      <section aria-labelledby="demo-config-title" className="demo-section">
        <div className="demo-section-heading">
          <div>
            <h2 id="demo-config-title">Simulator configuration</h2>
            <p>
              This server-only interface is available only in non-production
              environments with DEMO_MODE enabled.
            </p>
          </div>
          <span className={`demo-config-status ${simulatorConfigured ? "is-ready" : "is-incomplete"}`}>
            {simulatorConfigured ? "Configured" : "Setup required"}
          </span>
        </div>
        {!simulatorConfigured && (
          <p className="demo-setup-warning" role="alert">
            Set DEMO_SIMULATOR_SECRET (32+ characters), BANK_EMAIL_DOMAIN,
            SUPABASE_URL, and SUPABASE_SECRET_KEY in the local server
            environment. Secret values are never sent to the browser.
          </p>
        )}
      </section>

      <section aria-labelledby="demo-events-title" className="demo-section">
        <div className="demo-section-heading">
          <div>
            <h2 id="demo-events-title">DEMO event galleries</h2>
            <p>
              Upload your own test images, create a guest payment request in a
              gallery, then return here to simulate its bank notification.
            </p>
          </div>
          <FlaskConical aria-hidden="true" size={18} />
        </div>
        {events.length === 0 ? (
          <p className="demo-empty">No events found. Apply the development-only demo seed.</p>
        ) : (
          <ul className="demo-event-list">
            {events.map((event) => (
              <li key={event.id}>
                <span>
                  <strong>{event.name}</strong>
                  <small>{event.isActive ? "Active gallery" : "Inactive gallery"}</small>
                </span>
                <span className="demo-event-links">
                  <Link href={`/dashboard/events/${event.id}/photos`}>Manage test photos</Link>
                  <Link href={`/events/${event.slug}`}>Open gallery</Link>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="demo-requests-title" className="demo-section">
        <div className="demo-section-heading">
          <div>
            <h2 id="demo-requests-title">Recent payment requests</h2>
            <p>Latest 50 requests belonging to the signed-in photographer only.</p>
          </div>
        </div>
        {!simulatorConfigured && (
          <p className="demo-empty">Simulator scenarios are disabled until server configuration is complete.</p>
        )}
        {simulatorConfigured && requests.length === 0 ? (
          <p className="demo-empty">
            No requests yet. Open a DEMO gallery, select a photograph, and create
            a request using the normal guest checkout.
          </p>
        ) : (
          simulatorConfigured && (
            <div className="demo-request-list">
              {orderedRequests.map((request) => (
                <DemoRequestCard
                  action={action}
                  key={request.id}
                  request={request}
                  sourceTransactions={sourceTransactions}
                />
              ))}
            </div>
          )
        )}
      </section>
    </main>
  );
}
