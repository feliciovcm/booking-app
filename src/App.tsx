import { useEffect } from "react";
import { startConsent } from "./lib/consent";
import { AppRoutes } from "./routes";

export default function App() {
  // The cookie banner on the first visit; the saved choice after that.
  useEffect(() => startConsent(), []);
  return <AppRoutes />;
}
