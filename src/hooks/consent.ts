import { useSyncExternalStore } from "react";
import { analyticsAllowed, onConsentChange } from "../lib/consent";

/** Whether the visitor has allowed analytics, updated when they choose or change it. */
export const useAnalyticsConsent = () => useSyncExternalStore(onConsentChange, analyticsAllowed);
