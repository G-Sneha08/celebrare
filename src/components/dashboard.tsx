"use client";

import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  Camera,
  CircleDollarSign,
  FlaskConical,
  House,
  LogOut,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";

type PaymentStatus =
  | "PAID"
  | "PENDING"
  | "EXPIRED"
  | "REJECTED"
  | "DUPLICATE"
  | "LATE_PAYMENT"
  | "NEEDS_REVIEW";

type DashboardData = {
  eventCount: number;
  photoCount: number;
  paymentRequestCount: number;
  paymentStatusCounts: Record<PaymentStatus, number>;
  recentTransactions: {
    id: string;
    transactionId: string | null;
    amountPaise: number | null;
    reference: string | null;
    transactionAt: string | null;
    createdAt: string;
    status: PaymentStatus;
    eventName: string | null;
  }[];
};

type DashboardEvent = {
  id: string;
  name: string;
  eventDate: string | null;
  location: string | null;
  slug: string;
  isActive: boolean;
};

type DashboardProps = {
  email: string;
  name: string;
  upiId: string | null;
  dashboardData: DashboardData;
  events: DashboardEvent[];
  demoModeAvailable: boolean;
};

const paymentStatusLabels: Record<PaymentStatus, string> = {
  PAID: "Successful",
  PENDING: "Pending",
  EXPIRED: "Expired",
  REJECTED: "Rejected",
  DUPLICATE: "Duplicate",
  LATE_PAYMENT: "Late payment",
  NEEDS_REVIEW: "Needs review",
};

function formatEventDate(value: string | null) {
  if (!value) {
    return "Date not set";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatTransactionDate(value: string | null, fallback: string) {
  const date = value ?? fallback;

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
}

function formatRupees(amountPaise: number | null) {
  if (amountPaise === null) {
    return "Amount unavailable";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(amountPaise / 100);
}

export function Dashboard({
  email,
  name,
  upiId,
  dashboardData,
  events,
  demoModeAvailable,
}: DashboardProps) {
  const router = useRouter();
  const firstName = name.trim().split(/\s+/)[0] || "Photographer";
  const initials = firstName.slice(0, 1).toUpperCase();

  async function signOut() {
    try {
      const { error } = await createClient().auth.signOut();
      if (error) {
        throw error;
      }
      toast.success("You have been logged out.");
      router.replace("/login");
      router.refresh();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not log out. Please try again.";
      toast.error(message);
    }
  }

  const overview = [
    { label: "Total events", value: dashboardData.eventCount, icon: CalendarDays },
    { label: "Photographs", value: dashboardData.photoCount, icon: Camera },
    {
      label: "Payment requests",
      value: dashboardData.paymentRequestCount,
      icon: CircleDollarSign,
    },
    {
      label: "Successful payments",
      value: dashboardData.paymentStatusCounts.PAID,
      icon: ShieldCheck,
    },
    {
      label: "Pending payments",
      value: dashboardData.paymentStatusCounts.PENDING,
      icon: Activity,
    },
    {
      label: "Expired payments",
      value: dashboardData.paymentStatusCounts.EXPIRED,
      icon: CircleDollarSign,
    },
    {
      label: "Rejected transactions",
      value: dashboardData.paymentStatusCounts.REJECTED,
      icon: CircleDollarSign,
    },
    {
      label: "Late payments",
      value: dashboardData.paymentStatusCounts.LATE_PAYMENT,
      icon: Activity,
    },
    {
      label: "Duplicate transactions",
      value: dashboardData.paymentStatusCounts.DUPLICATE,
      icon: CircleDollarSign,
    },
    {
      label: "Needs review",
      value: dashboardData.paymentStatusCounts.NEEDS_REVIEW,
      icon: ShieldCheck,
    },
  ];

  return (
    <main className="dashboard-page">
      <aside aria-label="Dashboard navigation" className="dashboard-sidebar">
        <div className="dashboard-brand-row">
          <Link aria-label="Celebrare home" className="brand" href="/">
            <span className="brand-mark">
              <Sparkles aria-hidden="true" size={16} />
            </span>
            <span>celebrare</span>
          </Link>
          <button
            aria-label="Log out"
            className="dashboard-mobile-signout"
            onClick={signOut}
            type="button"
          >
            <LogOut aria-hidden="true" size={15} />
            <span>Log out</span>
          </button>
        </div>
        <span className="sidebar-label">WORKSPACE</span>
        <nav className="dashboard-nav">
          <a aria-current="page" className="active" href="#overview">
            <House aria-hidden="true" size={16} /> Overview
          </a>
          <Link href="/dashboard/events">
            <CalendarDays aria-hidden="true" size={16} /> Events
          </Link>
          <Link href="/dashboard/transactions">
            <ReceiptText aria-hidden="true" size={16} /> Transactions
          </Link>
          <Link href="/dashboard/settings">
            <UserRound aria-hidden="true" size={16} /> Settings
          </Link>
          {demoModeAvailable && (
            <Link href="/dashboard/demo">
              <FlaskConical aria-hidden="true" size={16} /> Demo & testing
            </Link>
          )}
        </nav>
        <div className="dashboard-sidebar-bottom">
          <div className="sidebar-profile">
            <span aria-hidden="true" className="avatar">{initials}</span>
            <span className="sidebar-profile-copy">
              <strong>{name}</strong>
              <small>{email}</small>
            </span>
            <button
              aria-label="Log out"
              className="dashboard-signout"
              onClick={signOut}
              title="Log out"
              type="button"
            >
              <LogOut aria-hidden="true" size={15} />
            </button>
          </div>
        </div>
      </aside>

      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <span className="dashboard-breadcrumb">Workspace / Overview</span>
          <div className="dashboard-topbar-right">
            <span className="connection-status">
              <span aria-hidden="true" className="connection-status-dot" />
              Live account data
            </span>
            <Link href="/dashboard/events">
              Manage events <ArrowUpRight aria-hidden="true" size={13} />
            </Link>
          </div>
        </header>
        <div className="dashboard-greeting" id="overview">
          <span className="eyebrow">YOUR CREATIVE SPACE</span>
          <h1>Good to have you, {firstName}.</h1>
          <p>Your event and transaction overview.</p>
        </div>

        <section aria-label="Workspace overview" className="overview-grid">
          {overview.map(({ label, value, icon: Icon }) => (
            <article className="overview-card" key={label}>
              <span className="overview-card-label">
                <Icon aria-hidden="true" size={14} /> {label}
              </span>
              <strong className="overview-card-value">{value.toLocaleString("en-IN")}</strong>
              <span className="overview-card-note">From your account</span>
            </article>
          ))}
        </section>

        <div className="dashboard-columns">
          <section aria-labelledby="events-title" className="dashboard-panel" id="events">
            <div className="panel-heading">
              <h2 id="events-title">Your events</h2>
              <Link href="/dashboard/events">View all</Link>
            </div>
            {events.length === 0 ? (
              <div className="empty-state">
                <span className="empty-state-icon">
                  <CalendarDays aria-hidden="true" size={19} />
                </span>
                <h3>Create your first event</h3>
                <p>Organize your work and generate a unique gallery URL.</p>
                <Link className="dashboard-inline-link" href="/dashboard/events/new">
                  Create event <ArrowUpRight aria-hidden="true" size={13} />
                </Link>
              </div>
            ) : (
              <ul className="dashboard-event-list">
                {events.map((event) => (
                  <li key={event.id}>
                    <span className="dashboard-event-icon">
                      <CalendarDays aria-hidden="true" size={15} />
                    </span>
                    <span className="dashboard-event-copy">
                      <strong>{event.name}</strong>
                      <small>
                        {formatEventDate(event.eventDate)}
                        {event.location ? ` · ${event.location}` : ""}
                      </small>
                    </span>
                    <span className={`event-status ${event.isActive ? "is-active" : "is-inactive"}`}>
                      <span aria-hidden="true" />
                      {event.isActive ? "Active" : "Inactive"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="setup-title" className="dashboard-panel">
            <div className="panel-heading">
              <h2 id="setup-title">Photographer profile</h2>
              <span>Account</span>
            </div>
            <div className="connection-card">
              <span className="connection-card-icon">
                <UserRound aria-hidden="true" size={17} />
              </span>
              <div>
                <h3>{name}</h3>
                <p>{email}</p>
              </div>
            </div>
            <div className="connection-card">
              <span className="connection-card-icon">
                <CircleDollarSign aria-hidden="true" size={17} />
              </span>
              <div>
                <h3>UPI account</h3>
                <p>{upiId ?? "Not configured"}</p>
              </div>
            </div>
          </section>
        </div>

        <section aria-labelledby="activity-title" className="dashboard-panel dashboard-activity" id="activity">
          <div className="panel-heading">
            <h2 id="activity-title">Recent transactions</h2>
            <Link href="/dashboard/transactions">View history</Link>
          </div>
          {dashboardData.recentTransactions.length === 0 ? (
            <div className="empty-state dashboard-activity-empty">
              <span className="empty-state-icon">
                <Activity aria-hidden="true" size={19} />
              </span>
              <h3>No transactions yet</h3>
              <p>Verified transaction activity will appear here when available.</p>
            </div>
          ) : (
            <div className="transaction-list">
              {dashboardData.recentTransactions.map((transaction) => (
                <article className="transaction-row" key={transaction.id}>
                  <span className={`transaction-status transaction-${transaction.status.toLowerCase()}`}>
                    <span aria-hidden="true" />
                    {paymentStatusLabels[transaction.status]}
                  </span>
                  <span className="transaction-main">
                    <strong>
                      {transaction.transactionId ?? transaction.reference ?? "Transaction reference unavailable"}
                    </strong>
                    <small>
                      {transaction.eventName ?? "Event unavailable"} ·{" "}
                      {formatTransactionDate(transaction.transactionAt, transaction.createdAt)}
                    </small>
                  </span>
                  <strong className="transaction-amount">
                    {formatRupees(transaction.amountPaise)}
                  </strong>
                </article>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Photographer profile" className="dashboard-bottom">
          <div>
            <h2>Profile and bank settings</h2>
            <p>
              Review your payout details and verification configuration.
            </p>
          </div>
          <Link aria-label="Open photographer settings" className="dashboard-bottom-icon" href="/dashboard/settings">
            <ShieldCheck aria-hidden="true" size={16} />
          </Link>
        </section>
      </section>
    </main>
  );
}
