-- Availability snapshot: every bookable day and its times, per clinic and treatment, so
-- the slot page reads two weeks in one query instead of waiting on the vendor.
--
-- The availability-refresh function fills it from Boulevard every 5 minutes (one query at
-- a time, as Boulevard asks). It's a snapshot, so it can be a few minutes old: holding a
-- time always checks it live first (the booking function's "hold" action).
--
-- Times are only start instants (UTC ISO), never vendor ids: [{ "start": "2026-12-03T17:40:00.000Z" }].
-- Same idea as Great Many's availability_snapshot table.

create table public.availability_snapshot (
  location_id  uuid not null references public.locations(id) on delete cascade,
  treatment_id uuid not null references public.treatments(id) on delete cascade,
  date         date not null,                       -- the clinic's local date
  times        jsonb not null default '[]'::jsonb check (jsonb_typeof(times) = 'array'),
  fetched_at   timestamptz not null default now(),  -- when the vendor was asked
  primary key (location_id, treatment_id, date)     -- also serves the page's query
);

-- Anyone may read it (no personal data); only the server writes.
revoke all on public.availability_snapshot from anon, authenticated;
grant select on public.availability_snapshot to anon, authenticated;
grant all on public.availability_snapshot to service_role;

alter table public.availability_snapshot enable row level security;

create policy "Anyone can read availability"
  on public.availability_snapshot
  for select
  to anon, authenticated
  using (true);

-- Refresh every 5 minutes, like the webhook jobs, with the same Vault secrets (the
-- function checks x-cron-secret against WEBHOOK_JOBS_SECRET). It replies 202 first.
set role postgres;

select cron.schedule(
  'availability-refresh',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/availability-refresh',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'webhook_jobs_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000
  );
  $$
);

reset role;
