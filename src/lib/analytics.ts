import type { AnalyticsBrowser, MiddlewareFunction } from "@segment/analytics-next";
import { storedCampaign, type Campaign } from "../utils/campaign";
import { pageName, withoutTreatment, type BrowserEventName, type BrowserEvents } from "./tracking-plan";

// Segment in the browser (docs/tracking-plan.md). The app calls loadAnalytics() on startup;
// analytics.js is imported lazily (its own chunk). Ad blockers often block Segment: then the
// funnel events are lost for that visitor and nothing else changes (the booking events come
// from the server). Only this file imports Segment; the rest of the app uses these functions.

// Wrapped in an object on purpose: AnalyticsBrowser is a thenable (it resolves to
// [Analytics, Context]), so returning it bare from .then() would make the promise adopt it
// and hand us that tuple instead of the client.
let loading: Promise<{ client: AnalyticsBrowser }> | null = null;

// Optional: without a browser write key (local dev, tests), nothing loads.
const writeKey = () => (import.meta.env.VITE_SEGMENT_WRITE_KEY as string | undefined) || null;

const stripService = (search: string) => {
  const params = new URLSearchParams(search);
  params.delete("service");
  const rest = params.toString();
  return rest ? `?${rest}` : "";
};

/**
 * Removes the treatment (?service=) from every URL Segment would send: page properties and
 * context.page on all events (analytics.js attaches the current page to track events too).
 * Destination filters can drop a property, not a value inside a URL.
 */
export const scrubTreatmentFromUrls: MiddlewareFunction = ({ payload, next }) => {
  const event = payload.obj as { properties?: Record<string, unknown>; context?: { page?: Record<string, unknown> } };
  for (const fields of [event.properties, event.context?.page]) {
    if (!fields) continue;
    for (const key of ["url", "referrer"]) if (typeof fields[key] === "string") fields[key] = withoutTreatment(fields[key] as string);
    if (typeof fields.search === "string") fields.search = stripService(fields.search);
  }
  next(payload);
};

/** Imports and starts analytics.js, once. */
export function loadAnalytics(): Promise<{ client: AnalyticsBrowser }> | null {
  const key = writeKey();
  if (!key) return null;
  loading ??= import("@segment/analytics-next").then(({ AnalyticsBrowser }) => {
    const client = AnalyticsBrowser.load({ writeKey: key });
    // Registered before any event is sent: the buffered client applies calls in order.
    void client.addSourceMiddleware(scrubTreatmentFromUrls);
    return { client };
  });
  return loading;
}

/** A tracking-plan event. A no-op without a write key; lost if Segment is blocked. */
export function track<E extends BrowserEventName>(event: E, properties: BrowserEvents[E]) {
  void loading?.then(({ client }) => client.track(event, properties));
}

/** A page view named by the tracking plan; routes the plan doesn't list are skipped. */
export function page(pathname: string) {
  const name = pageName(pathname);
  if (name) void loading?.then(({ client }) => client.page(name));
}

/** Signed in: who this is, by auth user id only (no email or name: the plan's rule 3). */
export function identify(userId: string) {
  void loading?.then(({ client }) => client.identify(userId));
}

/** Signed out: forget the user, so the next person on this device starts anonymous. */
export function resetIdentity() {
  void loading?.then(({ client }) => client.reset());
}

/**
 * Segment's anonymous id, for checkout to pass to the server. Null without Segment. When an
 * ad blocker stops analytics.js, user() never settles, so give up after a second: checkout
 * must never wait on analytics.
 */
export async function anonymousId(timeoutMs = 1000): Promise<string | null> {
  if (!loading) return null;
  const id = (await loading).client.user().then(
    (user) => user.anonymousId() ?? null,
    () => null,
  );
  const giveUp = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
  return Promise.race([id, giveUp]);
}

export type CheckoutAnalytics = { anonymousId?: string; campaign?: Campaign };

/**
 * What checkout tells the server for its Booking Completed: Segment's anonymousId (to join
 * the browser visit) and the landing campaign. Undefined when there's neither.
 */
export async function checkoutAnalytics(): Promise<CheckoutAnalytics | undefined> {
  const id = await anonymousId();
  const campaign = storedCampaign();
  if (!id && !campaign) return undefined;
  return { ...(id ? { anonymousId: id } : {}), ...(campaign ? { campaign } : {}) };
}

/** Tests only: forget the loaded client between tests. */
export function resetAnalyticsForTests() {
  loading = null;
}
