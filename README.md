# Great Many booking demo

A small copy of a clinic booking funnel: choose a treatment, a clinic and a time, then book
with a card on file. It runs on Supabase with a mock of Boulevard's Client API, and sends
booking events to Segment, Klaviyo and n8n.

## What's in it

```
React app (Vite) ──publishable key, RLS──► Supabase Postgres (treatments, locations, own bookings)
    │
    └──► Edge functions (hold the secrets)
           ├─ booking ──────────► mock-boulevard (OAuth2 + GraphQL, like Boulevard's Client API)
           ├─ boulevard-webhook ◄─ Boulevard webhooks (HMAC check, idempotent, settles bookings)
           ├─ webhook-jobs ◄────── pg_cron every 5 min (retries, reconciliation, silence alert)
           └─ availability-refresh ◄ pg_cron every 5 min (fills availability_snapshot from Boulevard)
Server booking events ──► Segment ──► Klaviyo (confirmation email), warehouse
Booking changes and alerts ──► n8n (self-hosted, ops flows)
```

- **Funnel:** `src/` (React 19, React Router, TanStack Query). Funnel state lives in the URL.
- **Booking:** `supabase/functions/booking`. Cart, dates, times, reserve, checkout, sign-in linking. Clients never write bookings directly.
- **Availability:** the slot page reads `availability_snapshot` in one query (every day and its times). `availability-refresh` keeps it a few minutes fresh, one Boulevard query at a time; holding a time checks it live.
- **Funnel log:** the booking function writes each step to `quiz_events` (session started, time held, booked), with a `quiz_funnel` view and 90-day retention.
- **Webhooks:** `supabase/functions/boulevard-webhook` acks fast and processes in the background; `webhook-jobs` retries up to 10 times, then reports dead letters.
- **Database:** `supabase/migrations` (grants first, then RLS per operation), tests in `supabase/tests` (pgTAP).
- **Tracking:** `docs/tracking-plan.md` is the source of truth for every Segment event.
- **Automations:** `automations/n8n` holds the exported workflow.

## Run it

```bash
npm install
cp .env.example .env.local   # fill in the project URL and publishable key
npm run dev
```

Function secrets for local serve and the smoke scripts go in `supabase/functions/.env`
(git-ignored). On the hosted project they're set with `npx supabase secrets set`.

| Secret | Used by | Notes |
|---|---|---|
| `BOULEVARD_BASE_URL`, `BOULEVARD_CLIENT_ID`, `BOULEVARD_CLIENT_SECRET`, `BOULEVARD_BUSINESS_ID` | booking, webhooks, jobs | The mock today; Boulevard's sandbox is the same code with other values |
| `MOCK_BLVD_*`, `MOCK_WEBHOOK_URL` | mock-boulevard | Mock only |
| `BOOKING_ALLOWED_ORIGINS` | booking | CORS allow-list |
| `WEBHOOK_JOBS_SECRET` | webhook-jobs, availability-refresh | Same value as `webhook_jobs_secret` in Vault, which the cron job sends |
| `SEGMENT_WRITE_KEY` | booking, webhooks, jobs | Server source key. Optional |
| `AUTOMATIONS_WEBHOOK_URL`, `AUTOMATIONS_SECRET` | webhooks, jobs | n8n. Optional |

Only `VITE_` variables reach the browser, and only public values go there (the publishable
key, Segment's browser key).

## Checks

CI (`.github/workflows/ci.yml`) runs these on every push and pull request:

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

```bash
npx supabase db start && npx supabase test db
```

Against the hosted project, before calling a change done:

```bash
npm run probe:rls
```

```bash
bash scripts/smoke-booking.sh
```

```bash
bash scripts/smoke-webhooks.sh
```

## Docs

- [docs/tracking-plan.md](docs/tracking-plan.md): Segment events and which destination gets what.
- [docs/production-checklist.md](docs/production-checklist.md): what changes between this demo and production.
- [PLAN.md](PLAN.md): build steps, decisions and runbooks.
- [CLAUDE.md](CLAUDE.md): rules for AI coding tools in this repo.
