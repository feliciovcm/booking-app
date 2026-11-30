// Browser events, as defined in docs/tracking-plan.md. Change that file first.
// They only exist after analytics consent. `treatment` is health information: in Segment
// it may reach only the warehouse and BAA-covered tools (see the plan's rule 2).

export type BrowserEvents = {
  "Treatment Selected": { treatment: string };
  "Clinic Selected": { treatment: string; location: string };
  "Time Held": { treatment: string; location: string };
  "Checkout Submitted": { treatment: string; location: string };
  "Consult Requested": Record<string, never>;
  "Signed In": Record<string, never>;
};

export type BrowserEventName = keyof BrowserEvents;

const PAGE_NAMES: Record<string, string> = {
  "/book/services": "Choose Treatment",
  "/book/location": "Choose Clinic",
  "/book/slot": "Choose Time",
  "/book/checkout": "Checkout",
  "/book/confirmed": "Booking Confirmed",
  "/book/call": "Free Consult",
  "/sign-in": "Sign In",
  "/my-bookings": "My Bookings",
};

/** The tracking plan's page name for a route, or null for routes we don't track. */
export const pageName = (pathname: string): string | null => PAGE_NAMES[pathname] ?? null;

/**
 * A URL with the `service` query parameter removed. Our funnel URLs carry the treatment
 * (?service=prp). Segment's destination filters can drop the `treatment` property but not
 * a value inside a URL, so page events send the URL without it.
 */
export function withoutTreatment(url: string): string {
  const parsed = new URL(url, "https://placeholder.invalid");
  parsed.searchParams.delete("service");
  const relative = !/^[a-z][a-z0-9+.-]*:/i.test(url);
  return relative ? parsed.pathname + parsed.search + parsed.hash : parsed.toString();
}
