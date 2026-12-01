-- Step 7: which browser visit a booking's analytics events belong to.
--
-- Checkout stores the browser's Segment anonymousId, so events the server sends later
-- (Boulevard webhooks: rescheduled, cancelled; a lost-response confirmation) join the same
-- visitor. It's a random id from analytics.js, not direct personal data. Null when Segment
-- was blocked or off in the browser.
alter table public.bookings
  add column analytics_anonymous_id text check (char_length(analytics_anonymous_id) between 1 and 100);
