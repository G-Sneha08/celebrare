# Celebrare

Celebrare helps event photographers share private photo galleries and receive
guest payments directly through UPI. The platform does not collect payments
through a payment gateway.

## Current implementation

Phases 1–13 establish the Next.js App Router, Supabase security foundation,
photographer event management, private photo uploads, public guest galleries,
direct UPI payment requests, and a bank-email verification framework:

- Responsive landing page describing the direct-UPI workflow.
- Supabase Auth photographer registration, login, logout, and password recovery.
- Protected dashboard route with verified sessions and an RLS-scoped photographer profile.
- Browser, server, and server-only admin Supabase client factories.
- Optional-safe Zod validation for public and server environment variables.
- PostgreSQL migrations for photographer, event, photo, payment, transaction,
  email event, and purchase data.
- Row Level Security and ownership constraints; payment verification records
  are read-only to authenticated photographers.
- Private `photo-originals` storage bucket with owner/event-scoped storage
  policies.
- Owner-scoped dashboard counts for events, photos, payment requests, payment
  states, and recent bank transaction records.
- Server-validated event creation, editing, activation/deactivation, deletion,
  and unique event-slug generation.
- Multi-image event uploads with image previews, individual INR pricing,
  upload progress, and file validation.
- Private original and WebP preview objects in the existing
  `photo-originals` bucket, with signed upload authorization and server-side
  content, size, event ownership, and photographer ownership checks.
- Photo price/visibility editing and guarded deletion with private object
  cleanup.
- Public `/events/<slug>` galleries for active events, with responsive
  preview-only photo selection and current per-photo prices.
- Guest email validation and a server-verified checkout review that rechecks
  event/photo availability and computes totals from current database prices.
- Atomic, idempotent guest payment-request creation with database-generated
  references, a photographer-payee snapshot, and exact five-minute expiry.
- Server-generated UPI payment links and QR codes, plus a session-protected
  pending/expired payment screen. Client actions cannot set a request to paid.
- A Cloudflare Email Worker ingress, bounded MIME parsing, first-header-only
  SPF/DKIM/DMARC validation, signed backend requests, replay protection, and an
  atomic service-role-only payment-matching service shared with the development
  simulator. Matching requires the correct photographer alias, allowlisted
  sender, credited payee, exact amount, unused transaction ID, trusted
  timestamp, and eligible payment request. A reference-free payment is
  automatically matched only when exactly one request window contains its
  transaction timestamp.
- A deliberately empty production bank-adapter registry and a synthetic
  `TEST DATA ONLY` adapter/fixture that is excluded from production processing.
  Until real bank formats and verified sender addresses are supplied, incoming
  bank messages cannot confirm payments.
- A payment-success view and guest-session-bound purchase retrieval. Only
  photographs linked to a confirmed purchase receive short-lived signed
  original-download URLs; the private originals bucket remains non-public.
- Photographer settings for name, UPI ID, and Supabase-confirmed email changes;
  bank sender allowlists are read-only and transaction/email-verification
  history is owner-scoped with sanitized outcomes.
- Development-only demo accounts/events and a signed server-side simulator
  for successful, rejected-sender, duplicate, and late payment scenarios.
  Simulated results pass through the same payment matcher as Cloudflare, and
  demo mode disables real UPI app and QR payment links.
- Vitest environment, authentication, event validation, and image-signature
  tests.
- Database-enforced payment-request rate limits, exact expiry-boundary
  handling, storage-path identity constraints, and additional ownership and
  download authorization checks.
- Responsive layout, focus, touch-target, and password-recovery error-state
  polish.

Dashboard counts and recent transaction activity use the authenticated
photographer's existing records. No sample transactions or statistics are
presented as real data.

## Technology

- Next.js 16 App Router, React, and TypeScript
- Tailwind CSS 4
- Supabase Auth and `@supabase/ssr`
- Cloudflare Workers and Email Routing (prepared, not deployed)
- Zod, Vitest, Lucide React, and Sonner

Tailwind CSS 4 is loaded through `src/app/globals.css` and the Turbopack
loader in `next.config.ts`; this project does not use a separate
`tailwind.config.*` file.

## Project structure

```text
src/
  app/                 App Router pages, server actions, and API routes
  components/          Auth, dashboard, gallery, payment, and settings UI
  lib/                 Auth, validation, payment, email, and Supabase helpers
  services/             Server-side data access and authorization
  types/                Shared TypeScript database types
supabase/
  migrations/           Ordered SQL schema and security migrations
  demo_seed.sql         Development-only demo records
  *verify.sql           Read-only database verification queries
workers/bank-email/
  src/                  Cloudflare Worker and email adapters
  test-fixtures/        Synthetic test-only email
tests/                  Vitest unit and route/handler tests
```

## Local setup

Use Node.js 22 LTS and npm. From the project root, install the locked
dependencies and create the local environment file:

```bash
npm ci
cp .env.example .env.local
```

On Windows PowerShell, use `Copy-Item .env.example .env.local` instead of
`cp`.

Then:

1. Set `NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from your Supabase project.
2. Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` for server-side public gallery
   reads, filtered private preview signing, and checkout price verification.
   The server secret must never be exposed to the browser or prefixed with
   `NEXT_PUBLIC_`.
3. Keep `DEMO_SIMULATOR_SECRET` and `WORKER_HMAC_SECRET` server-side only.
4. On a new Supabase project only, apply the Phase 2 database migration
   described below. If the Phase 2 tables already exist, do not rerun that
   migration. Apply only the additive migrations required by the features in
   use, including Phase 6 payment flow and public gallery access.
5. In Supabase **Authentication → URL Configuration**, set the local site URL
   to `http://localhost:3000` and allow the password-reset redirect
   `http://localhost:3000/reset-password`. Add the equivalent production
   origin and `/reset-password` path before deploying.
6. Configure Supabase email confirmation and delivery for your project.
7. Start the development server:

   ```bash
   npm run dev
   ```

The local app is available at `http://localhost:3000`.

Without Supabase configuration, public landing pages and production builds
remain available. Registration, login, and password recovery require the
public Supabase settings. Guest galleries, checkout, and payment requests also
require the server-only `SUPABASE_URL` and `SUPABASE_SECRET_KEY`. The dashboard
shows a setup message until public Supabase configuration is available.

## Database setup

For an existing project, first confirm which migrations have already been
applied. Apply only missing migrations, in timestamp order, using the Supabase
SQL Editor; do not replay schema or function migrations. The application does
not apply migrations automatically.

| Order | Migration |
| --- | --- |
| 1 | [`202611300001_phase2_core_schema.sql`](./supabase/migrations/202611300001_phase2_core_schema.sql) |
| 2 | [`202611300002_phase6_guest_payment_flow.sql`](./supabase/migrations/202611300002_phase6_guest_payment_flow.sql) |
| 3 | [`202611300003_public_event_gallery_rpc.sql`](./supabase/migrations/202611300003_public_event_gallery_rpc.sql) |
| 4 | [`202611300004_guest_payment_request_items_rpc.sql`](./supabase/migrations/202611300004_guest_payment_request_items_rpc.sql) |
| 5 | [`202611300005_phase7_bank_email_verification.sql`](./supabase/migrations/202611300005_phase7_bank_email_verification.sql) |
| 6 | [`202612010001_phase8_payment_matching.sql`](./supabase/migrations/202612010001_phase8_payment_matching.sql) |
| 7 | [`202612010002_phase9_purchase_downloads.sql`](./supabase/migrations/202612010002_phase9_purchase_downloads.sql) |
| 8 | [`202612010003_phase12_security_review.sql`](./supabase/migrations/202612010003_phase12_security_review.sql) |

`phase6_preflight.sql` and `phase12_security_verify.sql` are read-only
verification scripts, not migrations. Back up the project and run the relevant
preflight/verification queries before applying schema changes. The Phase 2
migration creates the nine base tables and private storage bucket; later
migrations add the guest checkout, gallery, payment processing, download, and
hardening functions and constraints.

The Phase 2 migration is a one-time schema reference:
[`supabase/migrations/202611300001_phase2_core_schema.sql`](./supabase/migrations/202611300001_phase2_core_schema.sql).
Do not run it against a project where any of its tables or objects already
exist; it is not an idempotent migration.

For a fresh Supabase project with none of the Phase 2 objects, apply it through
the Supabase dashboard:

1. Open the correct Supabase project and go to **SQL Editor**.
2. Create a new query and paste the complete migration file.
3. Review that the project is the intended target, then run the query once.
4. Confirm the nine application tables, RLS policies, and private
   `photo-originals` bucket were created.

The migration creates the photographer row from Supabase Auth in a
`SECURITY DEFINER` database trigger. It uses the authenticated user UUID as the
profile ID, and validates the submitted UPI ID against a database constraint.
Existing email-auth users are backfilled. Clients cannot insert profiles or
write payment, transaction, email-verification, or purchase records. Each
photographer's incoming email alias is currently a unique random local-part
token; a usable address requires a configured email domain and is deferred to
the Cloudflare phase.

Original object keys must use this structure:
`<photographer-uuid>/<event-uuid>/<photo-uuid>-original.<extension>`.
Storage policies restrict access to the owning photographer and their events;
there is no public or guest policy for originals. Restrictive policies add a
bucket-specific guard so a pre-existing permissive Storage policy cannot
expose this bucket.

### Storage setup

The Phase 2 migration creates the `photo-originals` bucket as private and adds
its ownership-scoped policies. On an existing project, verify that the bucket
exists and its public setting is off; do not make it public or replace the
policies with broad guest access. Guest previews use short-lived signed URLs
for visible preview objects. Original downloads use server-generated,
short-lived signed URLs only after the guest's paid purchase and selected-photo
authorization are confirmed.

The migration file has not been applied to a hosted project from this
workspace. A local `.env.local` is ignored by Git; its values were not printed
or included in build output. No Supabase CLI or direct PostgreSQL client is
available here, so the hosted schema has not been independently verified. Use
this Phase 2 migration only for a fresh project with none of its tables or
objects; it is not an instruction to rerun it on an existing project.

Phase 6 requires the additive migration
[`supabase/migrations/202611300002_phase6_guest_payment_flow.sql`](./supabase/migrations/202611300002_phase6_guest_payment_flow.sql).
On an existing project with the Phase 2 schema, apply only this Phase 6
migration once using the Supabase SQL Editor. It adds request idempotency and
payee snapshots, plus server-only transactional RPCs for creating requests and
refreshing expiry status. It does not drop or recreate tables or change
existing RLS policies/storage objects. The RPC validates active event and
visible photo ownership/prices under database locks, creates the request and
items in one transaction, and is executable only by `service_role`.
Do not rerun the Phase 2 migration.

The public gallery also requires the additive migration
[`supabase/migrations/202611300003_public_event_gallery_rpc.sql`](./supabase/migrations/202611300003_public_event_gallery_rpc.sql).
Apply it once to an existing Phase 2 database using the Supabase SQL Editor.
It adds a read-only RPC executable only by `service_role`; it does not grant
direct table access, modify RLS policies, or change storage policies. The RPC
returns active event details and visible preview paths only.

Guest payment pages also require the additive migration
[`supabase/migrations/202611300004_guest_payment_request_items_rpc.sql`](./supabase/migrations/202611300004_guest_payment_request_items_rpc.sql).
Apply it once after the Phase 6 migration. It adds a `service_role`-only,
session-bound RPC that returns only a request's photo IDs and item prices; it
does not grant direct table access or modify RLS policies.

The bank-email verification framework requires the additive migration
[`supabase/migrations/202611300005_phase7_bank_email_verification.sql`](./supabase/migrations/202611300005_phase7_bank_email_verification.sql).
Apply it once after migrations 001–004. It adds audit/idempotency metadata and a
`service_role`-only atomic processing RPC. It does not drop tables, alter RLS,
or change storage policies. Do not rerun the Phase 2 migration, and do not
apply this migration until the existing database has been backed up and the
target project confirmed.

Phase 8 requires the additive function migration
[`supabase/migrations/202612010001_phase8_payment_matching.sql`](./supabase/migrations/202612010001_phase8_payment_matching.sql).
Apply it once after migration 005. It replaces the existing
`process_bank_email_notification` function body; it adds no tables, columns,
policies, or storage objects. The shared processor continues to enforce
matching and state transitions in one database transaction. A reference-free
transaction is considered for payment only when its trusted timestamp is
inside exactly one request's creation-to-expiry window; otherwise ambiguous
cases go to review. A request already marked `EXPIRED` can become `PAID` only
when the transaction timestamp proves it occurred within the original window.
Transactions after expiry and requests already marked `LATE_PAYMENT` cannot
become `PAID`.

Phase 9 requires the additive migration
[`supabase/migrations/202612010002_phase9_purchase_downloads.sql`](./supabase/migrations/202612010002_phase9_purchase_downloads.sql).
Apply it once after migration 006. It adds a `service_role`-only RPC that
returns photo object paths only when the request is `PAID`, the guest session
matches, the purchase exists, and the purchase items intersect the request's
selected items with the same photographer and event. It does not change tables,
RLS, storage policies, or bucket visibility. The server uses those results to
create five-minute signed URLs; raw storage paths are not returned to the
browser.

Phase 12 hardening requires the additive migration
[`supabase/migrations/202612010003_phase12_security_review.sql`](./supabase/migrations/202612010003_phase12_security_review.sql).
Apply it manually after migrations 001–002. It tightens payment expiry so a
transaction timestamp equal to the expiry time is late, binds original and
preview object paths to their photo IDs, limits photographer names to the
profile form's 80-character maximum, and enforces a rolling limit of five new
payment requests per guest session and per event/email pair per hour. It does
not drop tables or change RLS/storage policies. It also checks that a bank
transaction has both its payment-request and event relationships set, or
neither. Before applying it to an existing database, run the read-only checks in
[`supabase/phase12_security_verify.sql`](./supabase/phase12_security_verify.sql)
to identify existing rows that would fail the new path/name constraints.
A previous user-provided report stated that this migration was applied to the
hosted project and the post-migration query returned zero invalid rows; this
workspace has not independently connected to Supabase to confirm that report.

Phase 10 adds `/dashboard/settings` and `/dashboard/transactions`. No database
migration is required: profile fields, sender allowlists, incoming aliases, and
photographer-owned transaction/email-event tables are already in the existing
schema. Profile email changes use Supabase Auth and its confirmation flow; the
existing database trigger synchronizes the profile only after confirmation.
Sender allowlists are displayed read-only because the project has no verified
sender-approval workflow. Automatic bank matching remains unavailable until a
verified production bank adapter and approved sender addresses are configured.

### Authentication setup

Supabase Auth handles photographer registration, login, logout, password
recovery, and confirmed email changes. The database creates or synchronizes a
photographer profile through its Auth trigger; clients must not insert profiles
directly. In Supabase **Authentication → URL Configuration**, set the local
site URL and allow `http://localhost:3000/reset-password`. Before production,
set the HTTPS Vercel site URL and its `/reset-password` redirect, then configure
the project's email confirmation and delivery provider. Test a real reset
email only after a reachable delivery provider is configured.

## Development-only demo and test mode

The demo interface is available at `/dashboard/demo` only when
`DEMO_MODE=true`, `NODE_ENV=development`, and `BANK_EMAIL_DOMAIN` ends in the
reserved `.invalid` top-level domain. The signed simulator uses
`DEMO_SIMULATOR_SECRET` only on the server and requires `BANK_EMAIL_DOMAIN`,
`SUPABASE_URL`, and `SUPABASE_SECRET_KEY`. The secret is never passed to the
browser. Production requests to the demo endpoint and actions are rejected.

To prepare two demo photographers in a development Supabase project:

1. Register two separate Auth accounts through the app:
   - `demo@gmail.com` — profile name `Demo Photographer One`, fictional demo
     UPI ID `demo1@upi`.
   - `demo2@gmail.com` — profile name `Demo Photographer Two`, fictional demo
     UPI ID `demo2@upi`.

   The UPI IDs are fictional and are not payment accounts. Confirm the accounts
   if required by the project's Supabase Auth configuration, then verify that
   each account can sign in.
2. In that development project only, run
   [`supabase/demo_seed.sql`](./supabase/demo_seed.sql) in the SQL Editor. It
   sets the two demo profiles, adds the reserved non-deliverable sender
   `demo-bank@demo.invalid`, and creates two clearly labelled demo events for
   each photographer. It is seed data, not a migration; it is not safe for a
   production project.
3. Sign in as each demo photographer and upload photographs you own or
   generated test images to the four seeded events. The seed does not fabricate
   photo or storage records.
4. Configure the local server environment (never browser variables) and restart
   the development server:

   ```dotenv
   DEMO_MODE=true
   DEMO_SIMULATOR_SECRET=<random-secret-at-least-32-characters>
   BANK_EMAIL_DOMAIN=demo.invalid
   ```

   Keep the existing Supabase public and server-only settings configured.
   `demo.invalid` is reserved and does not receive email. `DEMO_MODE` is
   disabled in production regardless of environment values.
5. While signed in as either demo photographer, open a seeded event gallery and
   create a payment request through the normal guest checkout. The payment page
   displays a DEMO warning and suppresses real UPI links and QR codes. Return to
   `/dashboard/demo` to run a scenario:
   - **Successful:** uses the request's saved payee, amount, and reference;
     only that request's selected photos are unlocked.
   - **Unapproved sender:** records a rejected email and leaves the request
     unpaid.
   - **Duplicate:** select a prior successful DEMO transaction from a different
     guest; the duplicate ID is recorded but is not assigned to the new request
     and creates no additional purchase.
   - **Late:** sends a server-generated trusted transaction timestamp one
     second after the request expiry; the request becomes `LATE_PAYMENT`.
6. Repeat while signed in as the other demo photographer. The page and action
   derive the alias and owner from the authenticated profile and only accept
   requests/events owned by that photographer.

All simulator-created IDs and email metadata are labelled DEMO. The simulator
does not send email or initiate a UPI transfer. Turn `DEMO_MODE` off after
development testing. The production bank adapter registry remains empty; this
simulator does not establish a real bank integration.

## Bank-email verification setup

The Phase 7 pipeline is a framework, not a live bank integration. No real bank
adapter or sender allowlist is configured, so actual notifications are not
eligible to confirm payments. The sample adapter and `.eml` fixture contain
synthetic values and are test-only; they must never be treated as bank evidence
or registered for production. Consequently, the Phase 9 success/download flow
can only be exercised after a trusted payment confirmation exists in a test
database.

The project currently has no purchased custom domain, configured Cloudflare
DNS zone, Email Routing configuration, deployed Worker, real bank notification
samples, or verified production sender allowlist. A custom domain is required
for photographer-specific incoming email aliases. Add the domain to Cloudflare,
complete the zone/nameserver setup, and enable Email Routing. Publish only the
MX/TXT records Cloudflare generates for that zone; this README does not invent
DNS records. Configure the route to deliver alias-domain messages to the
deployed Worker.

When verified bank samples and sender identities are available:

1. Apply migration 005 after the existing Phase 2–6 migrations, then apply
   migration 006 for Phase 8.
2. Set `BANK_EMAIL_DOMAIN` on the application server to the domain that will
   receive photographer-specific aliases.
3. Configure `BANK_EMAIL_DOMAIN` and `BACKEND_URL` as Cloudflare Worker
   variables. Set `WORKER_HMAC_SECRET` as a Cloudflare Worker secret and as a
   server-only application environment variable; use the same randomly
   generated value in both environments. Do not expose it to browsers or add it
   to source control.
4. Validate the Worker bundle without deploying:

   ```bash
   npx wrangler deploy --dry-run --config workers/bank-email/wrangler.toml
   ```

5. After verifying the parser and sender allowlist, authenticate Wrangler and
   deploy the Worker:

   ```bash
   npx wrangler login
   npx wrangler deploy --config workers/bank-email/wrangler.toml
   ```

6. Configure Cloudflare Email Routing to deliver the alias domain's mail to
   this Worker. Confirm it receives Cloudflare's own first
   `Authentication-Results` header and that the configured domain matches the
   application domain.
7. Only after independently verifying bank senders and message formats, add
   reviewed sender addresses to photographer allowlists and add narrowly
   scoped production adapters. Do not infer formats or sender addresses from
   the synthetic fixture.

The Worker sends a signed payload to `/api/bank-email`; the application checks
the signature, timestamp, nonce, recipient alias, and payload before invoking
the same payment-matching service used by the development-only signed simulator.
Unsupported, unauthenticated, unallowlisted, ambiguous, or late notifications
do not create a purchase. A confirmed transfer requires a parsed, allowlisted
notification with a trustworthy transaction timestamp within the request's
five-minute window. Hosted Supabase, Cloudflare routing, Worker deployment,
and real-bank processing have not been tested or configured from this
workspace.

## Vercel deployment

The app is prepared for Vercel but has not been deployed:

1. Push the project to a private or otherwise appropriately access-controlled
   GitHub repository and import it into Vercel as a Next.js project. Keep the
   project root at the repository root.
2. Add the environment variables from `.env.example` in Vercel's project
   settings. Configure the public Supabase URL and publishable key as browser
   variables; keep `SUPABASE_SECRET_KEY`, `WORKER_HMAC_SECRET`, and
   `DEMO_SIMULATOR_SECRET` server-only. Never prefix a secret with
   `NEXT_PUBLIC_`.
3. Set `APP_BASE_URL` to the final HTTPS origin, set `DEMO_MODE=false`, and
   configure Supabase **Authentication → URL Configuration** with the
   production site URL and reset-password redirect URL.
4. Deploy only after the required migrations have been applied and the
   Supabase callback and storage configuration have been checked.
5. If connecting the Worker later, configure its `BACKEND_URL` to the
   deployed application origin. The application and Worker require matching
   `WORKER_HMAC_SECRET` values.

Set preview and production environment variables separately. Do not use
production service credentials in untrusted preview deployments. A Vercel
deployment and live hosted-Supabase behavior have not been verified here.

## GitHub workflow

`.github/workflows/ci.yml` runs on pushes and pull requests. It installs the
locked dependencies, then runs TypeScript, ESLint, Vitest, a production build,
and a Wrangler dry-run. CI needs no Supabase, Cloudflare, Vercel, or bank
secrets; it does not deploy the site or Worker and does not apply migrations.
Protect the deployment branch with the repository's required status checks
before enabling any external deployment automation.

## Environment variables

| Variable | Required now | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | For authentication | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | For authentication | Browser-safe Supabase publishable key |
| `SUPABASE_URL` | Public gallery, checkout, and payment requests | Supabase URL for the server-only admin client |
| `SUPABASE_SECRET_KEY` | Public gallery, checkout, and payment requests | Server-only Supabase secret key |
| `APP_BASE_URL` | No | Canonical application URL for server integrations |
| `DEMO_MODE` | No; defaults off | Explicit demo-feature switch |
| `DEMO_SIMULATOR_SECRET` | No | Server-only demo simulator secret (minimum 32 characters) |
| `WORKER_HMAC_SECRET` | No | Shared secret for Cloudflare Worker requests (minimum 32 characters) |
| `BANK_EMAIL_DOMAIN` | No | Configured domain for photographer-specific bank-email aliases |

Empty and unconfigured optional values do not fail the build. When supplied,
URLs, paired Supabase settings, demo mode, and secret lengths are validated.
`.env.local` is ignored by Git.

## Checks and tests

```bash
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npx wrangler deploy --dry-run --config workers/bank-email/wrangler.toml
```

`npm test` runs the full Vitest suite, including demo scenarios, payment
request/action handlers, guest download authorization, the bank-email API
route, and Worker parser/protocol tests. These are local unit and
handler-level tests; Supabase calls are mocked in many tests. There is no live
hosted-Supabase or real-bank end-to-end integration suite configured in this
repository. A Wrangler dry-run checks Worker bundling only; it does not deploy
or test Cloudflare Email Routing.

## Current boundaries

The events list displays a generated `/events/<slug>` URL, an open-gallery link,
and a copy control. Active events serve visible photo previews from the
existing private bucket using short-lived signed URLs. Gallery reads and checkout verification
use a server-only Supabase secret; gallery data is read through the
service-role-only public-gallery RPC. Only filtered event details, preview
URLs, and visible photo prices are returned. Original paths and original signed
URLs are never exposed to guests. Checkout revalidates the active event and selected
visible photos and computes the displayed total from current database prices.
Payment request creation rechecks the price quote and writes its request/items
atomically. Payment references and photographer UPI/name snapshots are
server/database generated. A session-only idempotency key and database lock
prevent repeated active requests for the same guest/event session. UPI links
and QR codes are generated from the saved payee snapshot and integer-paise
amount. The database, not the browser timer, marks pending requests expired.
Event deletion is blocked when the event has photos or existing purchase/bank
transaction references; deactivation is the safer alternative when preserving
history.
Hosted Supabase behavior was not independently verified from this workspace.
A previous user-provided report stated that the Phase 12 migration was applied
and its post-migration verification query returned zero invalid rows; this
workspace did not connect to the hosted project to confirm that report.

Phases 3 and 4 use the existing `events` and `photos` tables, private
`photo-originals` bucket, and their existing RLS/storage policies. No schema,
bucket, or policy change was needed. Do not rerun the Phase 2 migration to use
these features. The uploader accepts JPEG, PNG, WebP, and AVIF images up to
50 MB each; it creates private 1600-pixel WebP previews for guest galleries.
HEIC is not accepted by the application because browser preview encoding is
not consistently supported.

Payment requests remain `PENDING` until their five-minute expiry marks them
`EXPIRED`. The Phase 7 code provides the backend verification framework, but
there are no production bank adapters, verified sender allowlists, or live
Cloudflare/Supabase integrations. Do not treat bank verification as active or
claim a payment has been confirmed based on the test fixture, UPI app return,
guest confirmation, screenshot, or browser timer. Purchases are recorded only
by the trusted database RPC after a valid notification. Paid guests can view
only purchase-linked photos for their session; original downloads use
short-lived server-generated signed URLs. Direct access to the originals
bucket remains private, and unsigned or unpaid requests receive no download
links.
Existing accounts created before Phase 2 can have a null UPI ID until they set
one in photographer settings; new registrations require a valid UPI ID in the
application form.
