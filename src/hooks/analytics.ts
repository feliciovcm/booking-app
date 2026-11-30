import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { identify, loadAnalytics, page, resetIdentity } from "../lib/analytics";
import { useSession } from "./auth";
import { useAnalyticsConsent } from "./consent";

export { track } from "../lib/analytics";

/**
 * Wires Segment to the app, once, in App: loads it when analytics is allowed, sends one page
 * view per route (query changes like the picked date aren't new pages), and identifies the
 * signed-in user (reset on sign-out). Without consent, none of this runs.
 */
export function useAnalytics() {
  const allowed = useAnalyticsConsent();
  const { pathname } = useLocation();
  const userId = useSession().session?.user.id;
  const identified = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (allowed) void loadAnalytics();
  }, [allowed]);

  useEffect(() => {
    if (allowed) page(pathname);
  }, [allowed, pathname]);

  useEffect(() => {
    if (!allowed) return;
    if (userId) identify(userId);
    else if (identified.current) resetIdentity();
    identified.current = userId;
  }, [allowed, userId]);
}
