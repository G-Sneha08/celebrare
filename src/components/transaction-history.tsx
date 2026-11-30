import Link from "next/link";
import { ArrowLeft, ArrowRight, Activity } from "lucide-react";
import type { TransactionHistoryPage } from "@/services/transaction-history";

type TransactionHistoryProps = TransactionHistoryPage & {
  photographerName: string;
};

function formatDate(value: string | null) {
  if (!value) {
    return "Not provided";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Not provided";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatAmount(amountPaise: number | null) {
  if (amountPaise === null) {
    return "Not available";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(amountPaise / 100);
}

function pageLink(page: number) {
  return page === 1 ? "/dashboard/transactions" : `/dashboard/transactions?page=${page}`;
}

export function TransactionHistory({
  transactions,
  emailEvents,
  page,
  hasPreviousPage,
  hasNextPage,
  photographerName,
}: TransactionHistoryProps) {
  return (
    <main className="event-page transaction-history-page">
      <header className="event-page-header">
        <Link className="event-back-link" href="/dashboard">
          <ArrowLeft aria-hidden="true" size={14} /> Dashboard
        </Link>
        <div className="event-page-title-row">
          <div>
            <span className="eyebrow">YOUR WORKSPACE</span>
            <h1>Transaction history</h1>
            <p>Verified transaction records and sanitized email-verification outcomes.</p>
          </div>
        </div>
      </header>

      <section aria-labelledby="transactions-title" className="history-section">
        <div className="history-section-heading">
          <div>
            <h2 id="transactions-title">Bank transactions</h2>
            <p>Transaction and payment details visible only to your account.</p>
          </div>
        </div>
        {transactions.length === 0 ? (
          <div className="event-empty">
            <span className="empty-state-icon"><Activity aria-hidden="true" size={20} /></span>
            <h2>No bank transactions on this page</h2>
            <p>Verified and reviewed transaction records will appear here.</p>
          </div>
        ) : (
          <div className="history-record-list">
            {transactions.map((transaction) => (
              <article className="history-record" key={transaction.id}>
                <div className="history-record-heading">
                  <div>
                    <span className={`transaction-status transaction-${transaction.paymentStatus.toLowerCase()}`}>
                      <span aria-hidden="true" />
                      {transaction.verificationOutcome}
                    </span>
                    <h3>{transaction.transactionId ?? "Transaction ID unavailable"}</h3>
                    <p>{transaction.explanation}</p>
                  </div>
                  <strong className="transaction-amount">
                    {formatAmount(transaction.amountPaise)}
                  </strong>
                </div>
                <dl className="history-details">
                  <div><dt>Photographer</dt><dd>{photographerName}</dd></div>
                  <div><dt>Event</dt><dd>{transaction.eventName ?? "Not linked"}</dd></div>
                  <div><dt>Guest email</dt><dd>{transaction.guestEmail ?? "Not linked"}</dd></div>
                  <div><dt>Payment status</dt><dd>{transaction.paymentStatus.replaceAll("_", " ")}</dd></div>
                  <div><dt>Transaction reference</dt><dd>{transaction.transactionReference ?? "Not provided"}</dd></div>
                  <div><dt>Transaction timestamp</dt><dd>{formatDate(transaction.transactionAt)}</dd></div>
                  <div><dt>Email received</dt><dd>{formatDate(transaction.emailReceivedAt)}</dd></div>
                  <div><dt>Email record created</dt><dd>{formatDate(transaction.createdAt)}</dd></div>
                </dl>
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="email-events-title" className="history-section">
        <div className="history-section-heading">
          <div>
            <h2 id="email-events-title">Email verification activity</h2>
            <p>Only sender metadata and sanitized outcomes are shown; raw email contents are not exposed.</p>
          </div>
        </div>
        {emailEvents.length === 0 ? (
          <div className="event-empty">
            <h2>No email verification activity on this page</h2>
            <p>Incoming notification outcomes will appear here.</p>
          </div>
        ) : (
          <div className="history-record-list">
            {emailEvents.map((event) => (
              <article className="history-record email-history-record" key={event.id}>
                <div className="history-record-heading">
                  <div>
                    <span className={`transaction-status transaction-${event.statusClass}`}>
                      <span aria-hidden="true" />
                      {event.outcome}
                    </span>
                    <h3>{event.senderEmail ?? "Sender unavailable"}</h3>
                    <p>{event.explanation}</p>
                  </div>
                  <span className="history-event-time">{formatDate(event.emailReceivedAt)}</span>
                </div>
                <dl className="history-details">
                  <div><dt>Photographer</dt><dd>{photographerName}</dd></div>
                  <div><dt>Recipient alias</dt><dd>{event.recipientAlias ?? "Not identified"}</dd></div>
                  <div><dt>Email received</dt><dd>{formatDate(event.emailReceivedAt)}</dd></div>
                  <div><dt>Outcome record created</dt><dd>{formatDate(event.createdAt)}</dd></div>
                </dl>
              </article>
            ))}
          </div>
        )}
      </section>

      {(hasPreviousPage || hasNextPage) && (
        <nav aria-label="Transaction history pages" className="history-pagination">
          {hasPreviousPage ? (
            <Link className="button button-quiet" href={pageLink(page - 1)}>
              <ArrowLeft aria-hidden="true" size={14} /> Newer activity
            </Link>
          ) : <span />}
          <span>Page {page}</span>
          {hasNextPage ? (
            <Link className="button button-quiet" href={pageLink(page + 1)}>
              Older activity <ArrowRight aria-hidden="true" size={14} />
            </Link>
          ) : <span />}
        </nav>
      )}
    </main>
  );
}
