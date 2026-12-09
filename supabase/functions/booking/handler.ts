// The booking function our frontend calls. Vendor-agnostic: it works with whatever
// BookingProvider the mapping tables point to, through the registry in Deps. Only
// index.ts (the composition root) knows which vendors exist.
//
// Anonymous visitors use it, so it accepts the publishable key (checked here; verify_jwt
// is off in config.toml, as Supabase's docs recommend for publishable-key functions).
//
// POST { action: "start", location, service }  -> { sessionId }
// POST { action: "dates", sessionId, from, to } -> { dates: ["2026-11-25", ...] }
// POST { action: "times", sessionId, date }     -> { times: [{ id, start }] }   start is UTC ISO
// POST { action: "hold",  sessionId, slotId }   -> { start, expiresAt }
// POST { action: "hold",  sessionId, date, start } -> same: a time from availability_snapshot,
//                                               checked live first (the snapshot may be stale)
// POST { action: "summary", sessionId }         -> { hold: { start, expiresAt } | null }
// POST { action: "checkout", sessionId, location, service, idempotencyKey, client, cardToken }
//                                               -> { bookingId, start }
// POST { action: "claim" }                      -> { claimed: 2 }   signed in only
//
// Signed-in visitors also send `authorization: Bearer <access token>`. Checkout then saves
// the booking as theirs, and "claim" links their earlier guest bookings by verified email.
// Only checkout and claim look at the token; a bad one is a 401, never a silent guest.
//
// Errors: { error: { code, message } } with our codes (see BookingErrorCode); message is
// safe to show the visitor.

import { z } from "zod";
import type { AutomationEvent } from "../_shared/automations.ts";
import type { ServerTrack } from "../_shared/segment.ts";
import { messageIdFor } from "../_shared/tracking-plan.ts";
import { BookingError, type BookingErrorCode, type BookingProvider } from "../_shared/booking-provider.ts";
import { createLogger, requestIdFrom, type Log, type Sink } from "../_shared/log.ts";

/** Our slugs resolved: the vendor that books them, its ids, and our own row ids (for bookings). */
export type Mapping = { provider: string; vendorLocationId: string; vendorServiceId: string; treatmentId: string; locationId: string };

/** A row of our bookings table, in the handler's names. Times are UTC ISO. */
export type BookingRow = {
  id: string;
  idempotencyKey: string;
  status: "held" | "confirmed" | "cancelled" | "expired";
  email: string;
  treatmentId: string;
  locationId: string;
  slotStart: string;
  provider: string;
  providerBookingId: string | null;
  /** The vendor's session (Boulevard: the cart), so reconciliation can ask how it ended. */
  providerSessionId: string | null;
  /** The signed-in user it belongs to (auth.users.id); null = guest. */
  userId: string | null;
  /** The browser's Segment anonymousId, so events sent later (webhooks) join the same visitor. */
  analyticsAnonymousId: string | null;
};

/** A funnel step for quiz_events (see its migration). value: the treatment, on session_started. */
export type FunnelEvent = {
  sessionId: string;
  slideKey: "slot" | "checkout";
  eventType: "session_started" | "time_held" | "booked";
  value?: string;
};

/** Who an access token belongs to, as Supabase Auth says. */
export type AuthUser = { id: string; email: string | null; emailVerified: boolean };

/** The bookings table, behind an interface so tests use memory and index.ts uses Postgres. */
export type BookingsRepo = {
  findByKey(idempotencyKey: string): Promise<BookingRow | null>;
  /** Inserts a held row, or returns the existing one if the key is taken (a concurrent retry). */
  insertHeld(row: Omit<BookingRow, "id" | "status" | "providerBookingId">): Promise<BookingRow>;
  confirm(id: string, providerBookingId: string): Promise<void>;
  expire(id: string): Promise<void>;
  /** Gives unowned bookings with this email (case-insensitive) to the user. Returns how many. */
  claimByEmail(userId: string, email: string): Promise<number>;
};

export type Deps = {
  /** Values of SUPABASE_PUBLISHABLE_KEYS. */
  publishableKeys: string[];
  /** Browser origins allowed to call us (CORS). */
  allowedOrigins: string[];
  /** Our slugs -> provider name and vendor ids, from the server-only mapping tables. Null if not bookable. */
  resolve: (locationSlug: string, serviceSlug: string) => Promise<Mapping | null>;
  /** Provider name (as stored in the mapping tables) -> a client for this request. */
  providers: Record<string, (log: Log) => BookingProvider>;
  bookings: BookingsRepo;
  /** Tells automations (n8n) about a booking change. Must not block or throw: index.ts sends in the background. */
  forward?: (event: AutomationEvent, log: Log) => void;
  /** Sends a server event to Segment. Must not block or throw: index.ts sends in the background. */
  track?: (input: ServerTrack, log: Log) => void;
  /** Logs a funnel step to quiz_events. Must not block or throw: index.ts writes in the background. */
  funnel?: (event: FunnelEvent, log: Log) => void;
  /** Supabase Auth: the user behind an access token, or null if it isn't valid (expired, forged). */
  users: { fromToken(token: string): Promise<AuthUser | null> };
  sink?: Sink;
};

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const slug = z.string().regex(/^[a-z0-9-]{1,64}$/);
const sessionId = z.string().min(3).max(250);
const MAX_RANGE_DAYS = 31;

// Who the booking is for. Boulevard fails the whole mutation on a phone that isn't E.164,
// so we refuse it here with a clear 400 instead of a confusing vendor error.
const client = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.email().max(254),
  phone: z.string().regex(/^\+[1-9]\d{6,14}$/).optional(),
});

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), location: slug, service: slug }),
  z.object({ action: z.literal("dates"), sessionId, from: date, to: date }),
  z.object({ action: z.literal("times"), sessionId, date }),
  // Either the vendor's slot id (from "times"), or a day and start from the snapshot.
  z.object({ action: z.literal("hold"), sessionId, slotId: z.string().min(1).max(100).optional(), date: date.optional(), start: z.iso.datetime().optional() }),
  z.object({ action: z.literal("summary"), sessionId }),
  z.object({ action: z.literal("claim") }),
  z.object({
    action: z.literal("checkout"),
    sessionId,
    location: slug,
    service: slug,
    // Made by the browser once per checkout attempt; the same key on a retry means "the same booking".
    idempotencyKey: z.uuid(),
    client,
    cardToken: z.string().min(1).max(200),
    // From the browser's analytics (docs/tracking-plan.md). Optional: Segment may be blocked.
    analytics: z
      .object({
        anonymousId: z.string().min(1).max(100).optional(),
        campaign: z.object(Object.fromEntries(["source", "medium", "name", "term", "content"].map((k) => [k, z.string().max(200).optional()]))).optional(),
      })
      .optional(),
  }),
]);

const STATUS: Record<BookingErrorCode, number> = {
  SLOT_UNAVAILABLE: 409,
  SESSION_EXPIRED: 409,
  INVALID: 400,
  UNAVAILABLE: 503,
  MISCONFIGURED: 502,
};

// Our session id records which provider owns it, so follow-up calls reach the same
// vendor without the browser knowing vendors exist: "<provider>|<vendor session id>".
const SEPARATOR = "|";
const toSessionId = (provider: string, vendorSessionId: string) => `${provider}${SEPARATOR}${vendorSessionId}`;
function fromSessionId(id: string): { provider: string; vendorSessionId: string } | null {
  const at = id.indexOf(SEPARATOR);
  return at > 0 ? { provider: id.slice(0, at), vendorSessionId: id.slice(at + 1) } : null;
}

export function createHandler(deps: Deps): (req: Request) => Promise<Response> {
  return async (req) => {
    const started = Date.now();
    const log = createLogger("booking", requestIdFrom(req), deps.sink);
    const origin = req.headers.get("origin");
    const cors: Record<string, string> = {
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-request-id",
      "access-control-allow-methods": "POST, OPTIONS",
      vary: "origin",
      ...(origin && deps.allowedOrigins.includes(origin) ? { "access-control-allow-origin": origin } : {}),
    };
    const fields: Record<string, string | undefined> = {};
    const reply = (status: number, body: unknown) => {
      log[status >= 500 ? "error" : status >= 400 ? "warn" : "info"]("booking request", { status, ms: Date.now() - started, ...fields });
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "x-request-id": log.requestId, ...cors } });
    };
    const fail = (status: number, code: string, message: string) => {
      fields.errorCode = code;
      return reply(status, { error: { code, message } });
    };

    // Preflight first: browsers send it without our headers.
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED", "Use POST.");

    // The publishable key is public, so this only keeps out callers that aren't our app's
    // clients. Abuse protection is rate limiting and bot checks, not this.
    if (!deps.publishableKeys.includes(req.headers.get("apikey") ?? "")) return fail(401, "UNAUTHORIZED", "Missing or invalid API key.");

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, "INVALID_REQUEST", "Something about this request isn't right.");
    const body = parsed.data;
    fields.action = body.action;

    /**
     * Who is calling: a user, null for a guest, or "invalid" for a token Auth rejects.
     * Signed out, supabase-js sends the publishable key as the bearer: that's a guest too.
     */
    const currentUser = async (): Promise<AuthUser | null | "invalid"> => {
      const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
      if (!token || deps.publishableKeys.includes(token)) return null;
      const user = await deps.users.fromToken(token);
      fields.signedIn = user ? "yes" : "invalid";
      return user ?? "invalid";
    };
    const signInAgain = () => fail(401, "SIGN_IN_AGAIN", "Your sign-in expired. Please sign in again.");

    /** The provider and vendor session behind one of our session ids. */
    const session = (id: string) => {
      const parts = fromSessionId(id);
      const make = parts && deps.providers[parts.provider];
      if (!parts || !make) throw new BookingError("SESSION_EXPIRED", "Your booking session expired. Please start again.");
      fields.provider = parts.provider;
      return { name: parts.provider, provider: make(log), id: parts.vendorSessionId };
    };

    try {
      switch (body.action) {
        case "start": {
          const mapping = await deps.resolve(body.location, body.service);
          const make = mapping && deps.providers[mapping.provider];
          if (!mapping || !make) return fail(404, "NOT_BOOKABLE", "This treatment can't be booked online at this clinic.");
          fields.provider = mapping.provider;
          const { sessionId } = await make(log).startSession(mapping.vendorLocationId, mapping.vendorServiceId);
          const ours = toSessionId(mapping.provider, sessionId);
          deps.funnel?.({ sessionId: ours, slideKey: "slot", eventType: "session_started", value: body.service }, log);
          return reply(200, { sessionId: ours });
        }
        case "dates": {
          const days = (Date.parse(body.to) - Date.parse(body.from)) / 86_400_000;
          if (!(days >= 0 && days < MAX_RANGE_DAYS)) return fail(400, "INVALID_RANGE", `Pick a range of up to ${MAX_RANGE_DAYS} days.`);
          const s = session(body.sessionId);
          return reply(200, { dates: await s.provider.availableDates(s.id, body.from, body.to) });
        }
        case "times": {
          const s = session(body.sessionId);
          return reply(200, { times: await s.provider.availableTimes(s.id, body.date) });
        }
        case "hold": {
          const s = session(body.sessionId);
          let slotId = body.slotId;
          if (!slotId) {
            if (!body.date || !body.start) return fail(400, "INVALID_REQUEST", "Something about this request isn't right.");
            // The snapshot can be minutes old: ask the vendor for that day now and hold the same start.
            const wanted = Date.parse(body.start);
            slotId = (await s.provider.availableTimes(s.id, body.date)).find((t) => Date.parse(t.start) === wanted)?.id;
            if (!slotId) throw new BookingError("SLOT_UNAVAILABLE", "That time was just taken. Please pick another.");
          }
          const held = await s.provider.hold(s.id, slotId);
          deps.funnel?.({ sessionId: body.sessionId, slideKey: "slot", eventType: "time_held" }, log);
          return reply(200, held);
        }
        case "summary": {
          // Only the hold goes back: the vendor ids are for our checks, not the browser.
          const s = session(body.sessionId);
          const { hold } = await s.provider.summary(s.id);
          return reply(200, { hold });
        }
        case "claim": {
          // Links earlier guest bookings to this account. Only by a verified email: otherwise
          // signing up with someone else's address would hand you their bookings.
          const user = await currentUser();
          if (user === "invalid") return signInAgain();
          if (!user) return fail(401, "SIGN_IN_REQUIRED", "Please sign in to see your bookings.");
          if (!user.emailVerified || !user.email) return fail(403, "EMAIL_NOT_VERIFIED", "Please confirm your email first.");
          const claimed = await deps.bookings.claimByEmail(user.id, user.email);
          fields.claimed = String(claimed);
          return reply(200, { claimed });
        }
        case "checkout": {
          // 0. Signed in? Then the booking is theirs. A bad token stops here, before any vendor call.
          const user = await currentUser();
          if (user === "invalid") return signInAgain();
          // Signed in, the booking is made with the account's email (the form locks it; this
          // is the real rule). Keeps "my bookings" and the vendor's client record on one address.
          if (user?.email && body.client.email.toLowerCase() !== user.email.toLowerCase()) {
            return fail(400, "EMAIL_MISMATCH", "Signed in, you can only book with your account's email.");
          }

          // 1. Seen this key before? Confirmed: answer from our table, no vendor call.
          //    Expired: that attempt is over; the browser makes a new key after picking a time.
          const existing = await deps.bookings.findByKey(body.idempotencyKey);
          if (existing) fields.bookingId = existing.id;
          if (existing?.status === "confirmed") return reply(200, { bookingId: existing.id, start: existing.slotStart });
          if (existing && existing.status !== "held") {
            throw new BookingError("SESSION_EXPIRED", "Your booking session expired. Please pick a time again.");
          }

          // 2. The browser's slugs, resolved, must belong to the same vendor as the session.
          const mapping = await deps.resolve(body.location, body.service);
          if (!mapping) return fail(404, "NOT_BOOKABLE", "This treatment can't be booked online at this clinic.");
          const s = session(body.sessionId);
          if (s.name !== mapping.provider) return fail(400, "INVALID_REQUEST", "Something about this request isn't right.");

          // 3. First attempt: check the browser's claims against the vendor, then record the
          //    intent. A retry (held row) skips this: if the lost response was a success, the
          //    cart has no live hold anymore, and checkout below answers correctly either way.
          let row = existing;
          if (!row) {
            const cart = await s.provider.summary(s.id);
            if (cart.vendorLocationId !== mapping.vendorLocationId || cart.vendorServiceId !== mapping.vendorServiceId) {
              return fail(400, "INVALID_REQUEST", "Something about this request isn't right.");
            }
            if (!cart.hold) throw new BookingError("SESSION_EXPIRED", "Your hold on this time ran out. Please pick a time again.");
            row = await deps.bookings.insertHeld({
              idempotencyKey: body.idempotencyKey,
              email: body.client.email,
              treatmentId: mapping.treatmentId,
              locationId: mapping.locationId,
              slotStart: cart.hold.start, // from the vendor, never from the browser
              provider: mapping.provider,
              providerSessionId: s.id,
              userId: user?.id ?? null,
              analyticsAnonymousId: body.analytics?.anonymousId ?? null,
            });
            fields.bookingId = row.id;
          }

          // 4. Book it with the vendor, then record the outcome.
          try {
            const { confirmationId } = await s.provider.checkout(s.id, body.client, body.cardToken);
            await deps.bookings.confirm(row.id, confirmationId);
            deps.forward?.({ type: "booking.confirmed", bookingId: row.id, location: body.location, treatment: body.service, start: row.slotStart }, log);
            // Identity comes from the row: a retry may have lost the analytics block.
            deps.track?.(
              {
                event: "Booking Completed",
                properties: {
                  booking_id: row.id,
                  treatment: body.service,
                  location: body.location,
                  start: row.slotStart,
                  provider: mapping.provider,
                  source: "checkout",
                  signed_in: Boolean(user),
                },
                identity: { userId: user?.id ?? row.userId, anonymousId: row.analyticsAnonymousId },
                fallbackAnonymousId: `booking:${row.id}`,
                messageId: messageIdFor("Booking Completed", row.id),
                email: body.client.email, // for Klaviyo's confirmation flow
                ...(body.analytics?.campaign ? { campaign: body.analytics.campaign } : {}),
              },
              log,
            );
            deps.funnel?.({ sessionId: body.sessionId, slideKey: "checkout", eventType: "booked" }, log);
            return reply(200, { bookingId: row.id, start: row.slotStart });
          } catch (error) {
            // A definite "no": this attempt is over. Anything else (vendor down, a timeout) may
            // or may not have booked, so the row stays held for the retry or the webhook.
            if (error instanceof BookingError && (error.code === "SLOT_UNAVAILABLE" || error.code === "SESSION_EXPIRED")) {
              await deps.bookings.expire(row.id);
            }
            throw error;
          }
        }
      }
    } catch (error) {
      if (error instanceof BookingError) {
        fields.vendorCode = error.vendorCode;
        return fail(STATUS[error.code], error.code, error.userMessage);
      }
      log.error("unexpected error", { action: body.action, errorName: error instanceof Error ? error.name : typeof error });
      return fail(500, "INTERNAL", "Something went wrong. Please try again.");
    }
  };
}
