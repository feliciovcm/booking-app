-- Availability snapshot checks. Run with the other tests: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;
set local role postgres;
set local search_path = "$user", public, extensions;

select plan(6);

insert into public.treatments (id, slug, name, price_cents, active)
values ('10000000-0000-0000-0000-0000000000b1', 'test-avail', 'Test', 100, true);
insert into public.locations (id, slug, name, address, timezone, active)
values ('20000000-0000-0000-0000-0000000000b1', 'test-avail-loc', 'Test Loc', 'x', 'America/New_York', true);
insert into public.availability_snapshot (location_id, treatment_id, date, times)
values ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', '2026-12-03',
        '[{"start": "2026-12-03T17:40:00.000Z"}]');

select throws_ok(
  $$ insert into public.availability_snapshot (location_id, treatment_id, date, times)
     values ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', '2026-12-04', '{}') $$,
  '23514', null, 'times must be a JSON array');

set local role anon;
select results_eq(
  $$ select jsonb_array_length(times) from public.availability_snapshot where location_id = '20000000-0000-0000-0000-0000000000b1' $$,
  $$ values (1) $$,
  'visitors can read the snapshot');
select throws_ok(
  $$ insert into public.availability_snapshot (location_id, treatment_id, date) values ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', '2026-12-05') $$,
  '42501', null, 'visitors cannot write it');
select throws_ok(
  $$ update public.availability_snapshot set times = '[]' $$,
  '42501', null, 'visitors cannot change it');

reset role;
set local role postgres;
select ok(
  (select relrowsecurity from pg_class where oid = 'public.availability_snapshot'::regclass),
  'RLS is on');
select results_eq(
  $$ select schedule, active from cron.job where jobname = 'availability-refresh' $$,
  $$ values ('* * * * *'::text, true) $$,
  'the refresh runs every minute, in short runs');

select * from finish();
rollback;
