// What an appointment change means for our bookings table. Vendor-neutral: it gets an
// AppointmentChange from the vendor's parser and never reads a vendor payload.
//
// Webhooks can arrive late, twice, or out of order, so every rule here is safe to run
// again and checks what it's about to overwrite:
// - created:     confirm our held row if its checkout response was lost; otherwise nothing
// - rescheduled: move the start, unless cancelled or older than a change already applied
// - cancelled:   cancel (it's final)
// A reschedule or cancel for an appointment we don't know throws: its CREATED may not be
// processed yet. The retry job runs it again, and the cap dead-letters bookings made
// outside our funnel.

import type { AutomationEvent } from "../_shared/automations.ts";
import type { ServerTrack } from "../_shared/segment.ts";
import { messageIdFor } from "../_shared/tracking-plan.ts";
import type { AppointmentChange } from "../_shared/booking-provider.ts";
import type { Log } from "../_shared/log.ts";

/** The part of a bookings row these rules read. vendorUpdatedAt: the latest change applied. */
export type BookingRef = { id: string; status: "held" | "confirmed" | "cancelled" | "expired"; vendorUpdatedAt: string | null };

/** The bookings table as webhook processing uses it. Times are UTC ISO. */
export type AppointmentBookings = {
  findByVendorId(provider: string, vendorAppointmentId: string): Promise<BookingRef | null>;
  /** A held row for this vendor location, start and email (case-insensitive): a checkout whose response was lost. */
  findHeld(provider: string, vendorLocationId: string, start: string, email: string): Promise<BookingRef | null>;
  confirm(id: string, vendorAppointmentId: string, occurredAt: string): Promise<void>;
  reschedule(id: string, start: string, occurredAt: string): Promise<void>;
  cancel(id: string, vendorUpdatedAt: string): Promise<void>;
  /** A booking as events describe it: our slugs, its current start, and who it belongs to. */
  describe(id: string): Promise<{ location: string; treatment: string; start: string; userId: string | null; anonymousId: string | null } | null>;
};

/** Sends a booking change to automations (n8n). Never throws (see _shared/automations.ts). */
export type Forward = (event: AutomationEvent, log: Log) => void | Promise<void>;
/** Sends a server event to Segment. Never throws (see _shared/segment.ts). */
export type Track = (input: ServerTrack, log: Log) => void | Promise<void>;
/** Where a booking change goes once it's made. Each is optional. */
export type Sinks = { forward?: Forward; track?: Track };

const FORWARDED = { confirmed: "booking.confirmed", rescheduled: "booking.rescheduled", cancelled: "booking.cancelled" } as const;

/** The error a reschedule or cancel throws for an appointment we have no row for. */
export const UNKNOWN_APPOINTMENT = "unknown appointment, waiting for its CREATED";

export type Outcome = "ignored" | "not ours" | "unchanged" | "confirmed" | "rescheduled" | "stale" | "cancelled";

const isOlder = (occurredAt: string, applied: string | null) => applied !== null && Date.parse(occurredAt) <= Date.parse(applied);
const latest = (a: string, b: string | null) => (b && Date.parse(b) > Date.parse(a) ? b : a);

export async function applyAppointmentChange(
  bookings: AppointmentBookings,
  provider: string,
  change: AppointmentChange | null,
  log: Log,
  sinks: Sinks = {},
): Promise<Outcome> {
  const { outcome, bookingId } = await decide(bookings, provider, change);
  log.info("appointment change applied", { provider, kind: change?.kind, outcome });

  // Only changes we actually made to a booking. A failed send never fails processing:
  // re-running it would change nothing, so the change itself is what we protect.
  const type = bookingId && outcome in FORWARDED ? FORWARDED[outcome as keyof typeof FORWARDED] : null;
  if (!type || !bookingId || !change || !(sinks.forward || sinks.track)) return outcome;
  try {
    const details = await bookings.describe(bookingId);
    if (!details) return outcome;
    const { location, treatment, start, userId, anonymousId } = details;
    // n8n gets its own fields only: never who the booking belongs to.
    await sinks.forward?.({ type, bookingId, location, treatment, start }, log);
    await sinks.track?.(toSegment(type, change.occurredAt, { bookingId, location, treatment, start, provider, userId, anonymousId }), log);
  } catch (error) {
    log.warn("booking event not delivered", { type, errorName: error instanceof Error ? error.name : typeof error });
  }
  return outcome;
}

/** The tracking plan's server event for a booking change made by a webhook. */
function toSegment(
  type: (typeof FORWARDED)[keyof typeof FORWARDED],
  occurredAt: string,
  b: { bookingId: string; location: string; treatment: string; start: string; provider: string; userId: string | null; anonymousId: string | null },
): ServerTrack {
  const base = { booking_id: b.bookingId, treatment: b.treatment, location: b.location, start: b.start };
  const who = { identity: { userId: b.userId, anonymousId: b.anonymousId }, fallbackAnonymousId: `booking:${b.bookingId}` };
  switch (type) {
    case "booking.confirmed":
      // Same messageId as checkout's Booking Completed: if both fire, Segment counts one.
      return {
        event: "Booking Completed",
        properties: { ...base, provider: b.provider, source: "webhook", signed_in: b.userId !== null },
        ...who,
        messageId: messageIdFor("Booking Completed", b.bookingId),
      };
    case "booking.rescheduled":
      // A booking can move more than once: the vendor's change time tells the moves apart.
      return { event: "Booking Rescheduled", properties: base, ...who, messageId: messageIdFor("Booking Rescheduled", b.bookingId, occurredAt) };
    case "booking.cancelled":
      return { event: "Booking Cancelled", properties: base, ...who, messageId: messageIdFor("Booking Cancelled", b.bookingId) };
  }
}

type Decision = { outcome: Outcome; bookingId?: string };

async function decide(bookings: AppointmentBookings, provider: string, change: AppointmentChange | null): Promise<Decision> {
  if (!change) return { outcome: "ignored" };
  const row = await bookings.findByVendorId(provider, change.vendorAppointmentId);

  switch (change.kind) {
    case "created": {
      if (row) {
        // Usually checkout confirmed it already. Never revive a cancelled or expired row.
        if (row.status !== "held") return { outcome: "unchanged" };
        await bookings.confirm(row.id, change.vendorAppointmentId, change.occurredAt);
        return { outcome: "confirmed", bookingId: row.id };
      }
      // No row has this vendor id: maybe our checkout booked it but never heard back.
      const lost = change.email ? await bookings.findHeld(provider, change.vendorLocationId, change.start, change.email) : null;
      if (!lost) return { outcome: "not ours" }; // booked by phone or at the front desk
      await bookings.confirm(lost.id, change.vendorAppointmentId, change.occurredAt);
      return { outcome: "confirmed", bookingId: lost.id };
    }
    case "rescheduled": {
      if (!row) throw new Error(UNKNOWN_APPOINTMENT);
      if (row.status === "cancelled") return { outcome: "unchanged" };
      if (isOlder(change.occurredAt, row.vendorUpdatedAt)) return { outcome: "stale" };
      await bookings.reschedule(row.id, change.start, change.occurredAt);
      return { outcome: "rescheduled", bookingId: row.id };
    }
    case "cancelled": {
      if (!row) throw new Error(UNKNOWN_APPOINTMENT);
      if (row.status === "cancelled") return { outcome: "unchanged" };
      // Cancelling is final, so even an older cancel applies; keep the newest event time.
      await bookings.cancel(row.id, latest(change.occurredAt, row.vendorUpdatedAt));
      return { outcome: "cancelled", bookingId: row.id };
    }
  }
}
