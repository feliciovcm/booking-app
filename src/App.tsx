import { useEffect } from "react";
import { useLocation } from "react-router";
import { useAnalytics } from "./hooks/analytics";
import { AppRoutes } from "./routes";
import { captureCampaign } from "./utils/campaign";

export default function App() {
  // The landing campaign (utm_*), first touch per tab, sent with checkout.
  const { search } = useLocation();
  useEffect(() => captureCampaign(search), [search]);
  // Segment in the browser (docs/tracking-plan.md).
  useAnalytics();
  return <AppRoutes />;
}
