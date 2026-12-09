-- quiz_events: a first-party log of the booking funnel, one row per step a visitor
-- reaches. Same shape as Great Many's quiz_events (session_id, slide_key, event_type, value).
--
-- Written only by the booking function, never the browser: it already sees every step
-- that matters (session started, time held, booked), so rows can't be faked or blocked
-- by an ad blocker. No grants for anon or authenticated at all.
--
-- How it relates to Segment (docs/tracking-plan.md): this is the raw, complete log we own
-- and query in SQL; Segment's server events feed the tools. Same steps, one definition.
--
-- `value` holds the treatment, which is health information, so rows are deleted after 90 days.

create table public.quiz_events (
  id          bigint generated always as identity primary key,
  session_id  text not null check (length(session_id) between 1 and 250),  -- our booking session id
  slide_key   text not null check (slide_key in ('slot', 'checkout')),
  event_type  text not null check (event_type in ('session_started', 'time_held', 'booked')),
  value       text check (length(value) <= 100),
  created_at  timestamptz not null default now()
);

-- The funnel view groups by session; the retention job scans by age.
create index quiz_events_session_idx on public.quiz_events (session_id, created_at);
create index quiz_events_created_at_idx on public.quiz_events (created_at);

revoke all on public.quiz_events from anon, authenticated;
grant all on public.quiz_events to service_role;
alter table public.quiz_events enable row level security;  -- no policies: clients get nothing

-- Funnel per treatment and day: sessions that started, held a time, and booked.
-- security_invoker so it runs with the caller's rights (service_role only, like the table).
create view public.quiz_funnel
with (security_invoker = true) as
select
  date_trunc('day', s.created_at)::date as day,
  s.value as treatment,
  count(distinct s.session_id) as sessions_started,
  count(distinct h.session_id) as times_held,
  count(distinct b.session_id) as booked
from public.quiz_events s
left join public.quiz_events h on h.session_id = s.session_id and h.event_type = 'time_held'
left join public.quiz_events b on b.session_id = s.session_id and b.event_type = 'booked'
where s.event_type = 'session_started'
group by 1, 2;

revoke all on public.quiz_funnel from anon, authenticated;
grant select on public.quiz_funnel to service_role;

-- Retention: every night, delete rows older than 90 days.
set role postgres;
select cron.schedule('quiz-events-retention', '15 3 * * *', $$ delete from public.quiz_events where created_at < now() - interval '90 days' $$);
reset role;
