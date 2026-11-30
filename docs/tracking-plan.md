# Tracking plan

Every event the booking app sends to Segment: its name, properties and types, who sends
it, and which destinations may receive each property. Code follows this file: the typed
definitions in `src/lib/tracking-plan.ts` (browser) and
`supabase/functions/_shared/tracking-plan.ts` (server) mirror it. Change this file first.

Names follow Segment's spec: Object + past-tense Action ("Booking Completed").

## Rules

1. **Consent first.** The browser loads analytics.js and sends events only after the visitor
   accepts the "analytics" category in the cookie banner. Server events are operational and
   always go out, carrying the choice in `context.consent.categoryPreferences`, so each
   destination can filter on it.
2. **The treatment is health information.** A hair-loss treatment tied to a person can tell
   an ad platform about a medical condition. Decided 2026-11-30: events carry it (browser
   events too, so the funnel can be broken down by treatment from the first step), and:
   - browser events only exist with consent (rule 1), and the banner's "Analytics"
     description says it includes which treatments the visitor looks at
   - the `treatment` property reaches only the warehouse and tools covered by a BAA. Ad
     platforms and GA4 must not get it: drop it with a destination filter, or connect those
     tools to a separate source that never carries it. No device-mode destinations (which
     load the vendor's script in our page) on a source that carries it.
   - page events are sent with the `service` query parameter removed from `url`, `path`,
     `search` and `referrer`. A destination filter can drop a property, not the treatment
     inside a URL, so without this the filters above would leak.
3. **No direct personal data in Segment** (no email, name or phone) in this step. Identity is
   the auth user id or Segment's anonymous id. Step 8 (Klaviyo) has to decide on email.
4. **One visitor.** Signed in: `userId` is the Supabase auth user id (`identify` on sign-in,
   `reset` on sign-out). Before that: Segment's `anonymousId`. The browser passes its
   `anonymousId` and consent to checkout; bookings store them, so later server events (from
   Boulevard webhooks) join the same visitor. A guest who declined has no `anonymousId`; the
   server uses `booking:<booking id>`.
5. **Server events count once.** Each has a deterministic `messageId`, so the same booking
   confirmed by checkout and by a webhook or reconciliation is one event.
6. **Campaigns.** `utm_*` from the landing URL go into `context.campaign` (analytics.js does
   this in the browser; checkout passes them on for the server events).

## Identity and context

| Field | Browser | Server |
|---|---|---|
| `userId` | auth user id when signed in | auth user id when the booking has one |
| `anonymousId` | Segment's, set by analytics.js | the browser's, stored on the booking; else `booking:<id>` |
| `context.consent.categoryPreferences` | `{ necessary: true, analytics: true }` (only sent with consent) | `{ necessary: true, analytics: <stored choice> }` |
| `context.campaign` | from analytics.js | `{ source, medium, name, term, content }` from checkout |

## Page events (browser, after consent)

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
| Page and browser track events | yes | yes (without `treatment`) | no | only with consent, without `treatment` |
| `treatment` (browser or server) | yes | **no** (GA4 has no BAA) | decide in step 8 | **never** |
| `location`, `start`, `booking_id` | yes | yes | decide in step 8 | `location` only |
| Server booking events | yes | yes (without `treatment`) | decide in step 8 | conversion only, no properties, only with consent |

In Segment, enforce this per destination with destination filters or by not connecting a
destination to the server source. Protocols (a paid tier) can block events that don't match
this plan.
