# Rules for AI coding tools in this repo

Read README.md first. These rules hold for every change, whoever or whatever writes it.

## Never
- Put a secret in a `VITE_` variable, in `src/`, or in git. Secrets live in Supabase secrets,
  Vault, or the git-ignored `supabase/functions/.env`. Never print their values.
- Let the browser write bookings, `webhook_events` or mapping tables. Writes go through an
  edge function using the service role.
- Log personal or health data: no names, emails, phones or treatments in logs. Ids only.
- Send the treatment to an ad platform or GA4, or email anywhere except the server's
  Booking Completed (docs/tracking-plan.md, rules 2 and 3).
- Run commands against the hosted project that change it (`db push`, `functions deploy`,
  `secrets set`) without the developer asking. Reading is fine.
- Edit an applied migration. Add a new one.
- Run Prettier: the project doesn't use it.

## Always
- **Migrations:** `revoke all` first, then explicit grants per table (also for
  `service_role`), `enable row level security`, and one policy per operation. Add or update
  pgTAP tests in `supabase/tests` for every grant or policy change.
- **Edge functions:** keep `index.ts` as wiring only. Logic goes in `handler.ts` with its
  dependencies injected, so it's tested in memory with Vitest.
- **Webhooks:** verify the signature, record the event before processing (idempotent on
  the vendor's event id), ack fast, and make processing safe to retry.
- **Calls to third parties** (Segment, n8n, Klaviyo) never block or fail a booking: one try,
  a short timeout, log the outcome.
- **Tracking:** change `docs/tracking-plan.md` first, then the typed plans in
  `src/lib/tracking-plan.ts` and `supabase/functions/_shared/tracking-plan.ts`.
- **Tests first** for bug fixes: a failing test that shows the bug, then the fix.

## Before calling a change done
Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. For database
changes, also `npx supabase db start && npx supabase test db`. CI runs the same checks;
a pull request needs them green and one human review.

## Text
No em dashes, no filler. Commit messages say what changed and why, in the imperative.
