# Tracking plan

Every event the booking app sends to Segment: its name, properties and types, who sends
it, and which destinations may receive each property. Code follows this file: the typed
definitions in `src/lib/tracking-plan.ts` (browser) and
`supabase/functions/_shared/tracking-plan.ts` (server) mirror it. Change this file first.

Names follow Segment's spec: Object + past-tense Action ("Booking Completed").

## Rules

1. **No consent banner (a US demo; decided 2026-11-30).** The browser loads analytics.js on
   startup. Ad blockers often block it: then that visitor's browser events are lost and
   nothing else changes, because the events that matter (bookings) come from the server,
   which blockers can't touch. In production, health data makes consent worth revisiting
   (Washington's My Health My Data Act, Global Privacy Control): see INTERVIEW.md.
2. **The treatment is health information.** A hair-loss treatment tied to a person can tell
   an ad platform about a medical condition. Decided 2026-11-30: events carry it (browser
   events too, so the funnel can be broken down by treatment from the first step), and:
   - the `treatment` property reaches only the warehouse and tools covered by a BAA. Ad
     platforms and GA4 must not get it: drop it with a destination filter, or connect those
     tools to a separate source that never carries it. No device-mode destinations (which
     load the vendor's script in our page) on a source that carries it.
   - page events are sent with the `service` query parameter removed from `url`, `path`,
     `search` and `referrer`. A destination filter can drop a property, not the treatment
     inside a URL, so without this the filters above would leak.
3. **Email only on the server's Booking Completed (decided 2026-12-01, for Klaviyo).** It
   goes in `context.traits.email`, so Klaviyo can find the profile and send the confirmation.
   No name or phone anywhere, and no email in browser events. Identity is still the auth user
   id or Segment's anonymous id.
4. **One visitor.** Signed in: `userId` is the Supabase auth user id (`identify` on sign-in,
   `reset` on sign-out). Before that: Segment's `anonymousId`. The browser passes its
   `anonymousId` to checkout; bookings store it, so later server events (from Boulevard
   webhooks) join the same visitor. When Segment was blocked there's no `anonymousId`; the
   server uses `booking:<booking id>`.
5. **Server events count once.** Each has a deterministic `messageId`, so the same booking
   confirmed by checkout and by a webhook or reconciliation is one event.
6. **Campaigns.** `utm_*` from the landing URL go into `context.campaign` (analytics.js does
   this in the browser; checkout passes them on for the server events).

7. **`quiz_events` is our raw funnel log, Segment feeds the tools.** The booking function
   writes the same steps (session started, time held, booked) to Postgres for SQL and
   retention we control (90 days). Not a second definition: the steps match the server
   events above.

## Identity and context

| Field | Browser | Server |
|---|---|---|
| `userId` | auth user id when signed in | auth user id when the booking has one |
| `anonymousId` | Segment's, set by analytics.js | the browser's, stored on the booking; else `booking:<id>` |
| `context.campaign` | from analytics.js | `{ source, medium, name, term, content }` from checkout |

## Page events (browser)

`page(name)` per route, with the scrubbed URL (rule 2).

| Route | Name |
|---|---|
| `/book/services` | Choose Treatment |
| `/book/location` | Choose Clinic |
| `/book/slot` | Choose Time |
| `/book/checkout` | Checkout |
| `/book/confirmed` | Booking Confirmed |
| `/book/call` | Free Consult |
| `/sign-in` | Sign In |
| `/my-bookings` | My Bookings |

## Track events

| Event | Sent by | Properties | When |
|---|---|---|---|
| Treatment Selected | browser | `treatment` | a treatment is picked |
| Clinic Selected | browser | `treatment`, `location` | a clinic is picked |
| Time Held | browser | `treatment`, `location` | a time is held for the visitor |
| Checkout Submitted | browser | `treatment`, `location` | the checkout form passes validation and is sent |
| Consult Requested | browser | none | the free consult form is sent |
| Signed In | browser | none | the email code is accepted |
| Booking Completed | server | `booking_id`, `treatment`, `location`, `start`, `provider`, `source`, `signed_in` | a booking is confirmed (checkout, a webhook for a lost response, or reconciliation) |
| Booking Rescheduled | server | `booking_id`, `treatment`, `location`, `start` | a Boulevard webhook moved it |
| Booking Cancelled | server | `booking_id`, `treatment`, `location`, `start` | a Boulevard webhook cancelled it |

### Property types

| Property | Type | Example |
|---|---|---|
| `location` | string, our clinic slug | `noho` |
| `treatment` | string, our treatment slug | `prp` |
| `booking_id` | string, our `bookings.id` (uuid) | `be1ef0d9-…` |
| `start` | string, ISO 8601 UTC | `2026-11-28T20:00:00.000Z` |
| `provider` | string, the booking vendor | `boulevard` |
| `source` | `"checkout"` \| `"webhook"` \| `"reconciliation"` | `checkout` |
| `signed_in` | boolean | `true` |

## Which destination gets what

| Property or event | Warehouse | Product analytics (GA4) | Klaviyo | Ad platforms |
|---|---|---|---|---|
| Page and browser track events | yes | yes (without `treatment`) | no | without `treatment` |
| `treatment` (browser or server) | yes | **no** (GA4 has no BAA) | yes, server source only (needs a BAA in production) | **never** |
| `location`, `start`, `booking_id` | yes | yes | yes | `location` only |
| Server booking events | yes | yes (without `treatment`) | Booking Completed only | conversion only, no properties |
| `context.traits.email` (Booking Completed) | yes | **no** | yes | **never** |

In Segment, enforce this per destination with destination filters or by not connecting a
destination to the server source. Protocols (a paid tier) can block events that don't match
this plan.
