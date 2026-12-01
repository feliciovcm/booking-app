# From demo to production

What this demo cuts short, and what a real release would need. Grouped by area, most
important first.

## Environments
- **Two Supabase projects:** staging and production, never shared. Same migrations, different
  secrets and data. Today there's one hosted project.
- **Boulevard:** staging points at Boulevard's sandbox, production at the live API. Only
  `BOULEVARD_*` secrets change (the provider name stays `boulevard`).
- **Third parties per environment:** separate Segment sources (staging events never reach
  production Klaviyo), a Klaviyo test account or list, a staging n8n.
- **Seed data:** demo rows live in a migration today. Move them to `supabase/seed.sql` so
  production never gets them.

## Releases
- **Branches:** short-lived branches, pull requests into `main`, CI green and one review.
- **Staging first:** merge to `main` deploys to staging (migrations, then functions). A tag
  or a manual approval promotes the same commit to production.
- **Deploys from CI, not laptops:** a Supabase access token as a GitHub secret, one per
  environment, so no one needs production credentials locally.
- **Migrations are forward-only and backward-compatible:** add a column, deploy code that
  uses it, drop the old one in a later release. Functions and database deploy separately, so
  each release must work with the previous version of the other.

## Secrets
- Function secrets in Supabase secrets, scheduled-job secrets in Vault, CI secrets in GitHub
  environments. Never in git, never in `VITE_` variables.
- Scoped API keys: the Klaviyo key for Segment uses full access in the demo; production
  gets only the scopes Segment needs.
- Rotation plan for each secret, and who owns it.

## Privacy and health data
- **BAA** with every tool that receives the treatment tied to a person (Klaviyo, the
  warehouse). Without one, a destination filter drops `treatment`.
- **Consent:** the demo has no banner (a US demo). Revisit for Washington's My Health My
  Data Act and Global Privacy Control before launch.
- **Retention:** how long `webhook_events` payloads (which hold client details) are kept,
  and a job that deletes them.

## Reliability and monitoring
- **Alerts go to people:** dead letters and webhook silence reach n8n today; production
  routes them to Slack or on-call with a named owner.
- **Error tracking** for the app and functions (Sentry or similar), with personal data
  scrubbed.
- **Log drain** from Supabase to a searchable store with retention.
- **Load check** on the booking function before a campaign.
- **Webhook intake behind a Worker** if more sources are added (see PLAN.md).

## Review guide (for AI-assisted changes)
A reviewer checks, in this order:
1. **Data access:** any new table, grant or policy has pgTAP tests; nothing new is
   readable by `anon`; the browser still never writes bookings.
2. **Secrets and personal data:** none in client code, logs or URLs.
3. **Retries and idempotency:** webhook and checkout paths stay safe to run twice.
4. **Tracking plan:** events match `docs/tracking-plan.md`; no new destination gets the
   treatment or email without a decision recorded there.
5. **Tests:** a change in behavior comes with a test that would fail without it.
