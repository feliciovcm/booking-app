-- Step 7 (Segment) database checks. Run with the other tests: npm run db:test
-- One transaction, rolled back at the end. Same setup as rls.test.sql.
begin;
create extension if not exists pgtap with schema extensions;
set local role postgres;
set local search_path = "$user", public, extensions;

select plan(4);

select has_column('public', 'bookings', 'analytics_anonymous_id', 'bookings keeps the browser''s Segment anonymousId');

insert into public.treatments (id, slug, name, price_cents, active)
values ('10000000-0000-0000-0000-0000000000a1', 'test-analytics', 'Test', 100, true);
insert into public.locations (id, slug, name, address, timezone, active)
values ('20000000-0000-0000-0000-0000000000a1', 'test-analytics-loc', 'Test Loc', 'x', 'America/New_York', true);

-- One booking, inserted with a given anonymousId.
create function pg_temp.book(p_key text, p_anonymous_id text) returns void language sql as $$
  insert into public.bookings (email, treatment_id, location_id, slot_start, provider, idempotency_key, analytics_anonymous_id)
  values ('guest@test.dev', '10000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', now(), 'boulevard', p_key, p_anonymous_id);
$$;

select lives_ok($$ select pg_temp.book('k1', 'anon-123') $$, 'an anonymousId is kept');
select lives_ok($$ select pg_temp.book('k2', null) $$, 'no anonymousId (Segment blocked) is fine');
select throws_ok(
  $$ select pg_temp.book('k3', repeat('x', 101)) $$, '23514', null,
  'an anonymousId longer than 100 characters is refused');

select * from finish();
rollback;
