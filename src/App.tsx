import { useEffect } from "react";
import { useAnalytics } from "./hooks/analytics";
import { startConsent } from "./lib/consent";
import { AppRoutes } from "./routes";

export default function App() {
  // The cookie banner on the first visit; the saved choice after that.
  useEffect(() => startConsent(), []);
  // Segment, once analytics is allowed (docs/tracking-plan.md).
  useAnalytics();
  return <AppRoutes />;
}
