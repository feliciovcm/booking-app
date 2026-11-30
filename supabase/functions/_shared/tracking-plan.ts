// Server events, as defined in docs/tracking-plan.md. Change that file first.
// These may carry the treatment: they go to the warehouse and BAA-covered tools only,
// never to ad destinations (enforced per destination in Segment).

type BookingProperties = {
  booking_id: string;
  /** Our treatment slug. Health information: see the destination table in the plan. */
  treatment: string;
  /** Our clinic slug. */
  location: string;
  /** ISO 8601, UTC. */
  start: string;
};

export type ServerEvents = {
  "Booking Completed": BookingProperties & {
    provider: string;
    source: "checkout" | "webhook" | "reconciliation";
    signed_in: boolean;
  };
  "Booking Rescheduled": BookingProperties;
  "Booking Cancelled": BookingProperties;
};

export type ServerEventName = keyof ServerEvents;

/** Who an event is about, and what they agreed to. No email or name, by the plan's rule 3. */
export type AnalyticsIdentity = {
  /** Supabase auth user id, when the booking has one. */
  userId: string | null;
  /** Segment's browser anonymousId, stored on the booking; null for a guest who declined. */
  anonymousId: string | null;
  /** The visitor's "analytics" choice in the cookie banner; null if we never heard it. */
  analyticsConsent: boolean | null;
};

/** utm_* from the landing URL, passed on by checkout. */
export type Campaign = Partial<Record<"source" | "medium" | "name" | "term" | "content", string>>;

/**
 * The deterministic messageId Segment dedupes on: the same booking confirmed by checkout
 * and by a webhook or reconciliation is one event.
 */
export const messageIdFor = (event: ServerEventName, bookingId: string, discriminator = "") =>
  `${event.toLowerCase().replace(/\s+/g, "-")}:${bookingId}${discriminator && `:${discriminator}`}`;
