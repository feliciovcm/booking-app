-- quiz_events checks. Run with the other tests: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;
set local role postgres;
set local search_path = "$user", public, extensions;

select plan(8);

insert into public.quiz_events (session_id, slide_key, event_type, value) values
  ('s1', 'slot', 'session_started', 'prp'),
  ('s1', 'slot', 'time_held', null),
  ('s1', 'checkout', 'booked', null),
  ('s2', 'slot', 'session_started', 'prp');

select throws_ok(
  $$ insert into public.quiz_events (session_id, slide_key, event_type) values ('s3', 'slot', 'clicked') $$,
  '23514', null, 'only known event types');
select throws_ok(
  $$ insert into public.quiz_events (session_id, slide_key, event_type, value) values ('s3', 'slot', 'session_started', repeat('x', 101)) $$,
  '23514', null, 'value is at most 100 characters');

select results_eq(
  $$ select treatment, sessions_started, times_held, booked from public.quiz_funnel where treatment = 'prp' $$,
  $$ values ('prp'::text, 2::bigint, 1::bigint, 1::bigint) $$,
  'the funnel counts sessions per step');

set local role anon;
select throws_ok($$ select * from public.quiz_events $$, '42501', null, 'visitors cannot read the log');
select throws_ok(
  $$ insert into public.quiz_events (session_id, slide_key, event_type) values ('s9', 'slot', 'session_started') $$,
  '42501', null, 'visitors cannot write to it');
select throws_ok($$ select * from public.quiz_funnel $$, '42501', null, 'visitors cannot read the funnel');

reset role;
set local role postgres;
select ok((select relrowsecurity from pg_class where oid = 'public.quiz_events'::regclass), 'RLS is on');
select results_eq(
  $$ select schedule from cron.job where jobname = 'quiz-events-retention' $$,
  $$ values ('15 3 * * *'::text) $$,
  'old rows are deleted nightly');

select * from finish();
rollback;
