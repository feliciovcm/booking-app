import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { identify, loadAnalytics, page, resetIdentity } from "../lib/analytics";
import { useSession } from "./auth";

export { track } from "../lib/analytics";

/**
 * Wires Segment to the app, once, in App: loads it on startup, sends one page view per route
 * (query changes like the picked date aren't new pages), and identifies the signed-in user
 * by id (reset on sign-out).
 */
export function useAnalytics() {
  const { pathname } = useLocation();
  const userId = useSession().session?.user.id;
  const identified = useRef<string | undefined>(undefined);

  useEffect(() => {
    void loadAnalytics();
  }, []);

  useEffect(() => page(pathname), [pathname]);

  useEffect(() => {
    if (userId) identify(userId);
    else if (identified.current) resetIdentity();
    identified.current = userId;
  }, [userId]);
}
