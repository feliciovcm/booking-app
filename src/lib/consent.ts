import * as CookieConsent from "vanilla-cookieconsent";
import "vanilla-cookieconsent/dist/cookieconsent.css";

// The cookie banner (vanilla-cookieconsent). Opt-in: nothing but necessary cookies until the
// visitor allows analytics. The choice lives in a first-party cookie (cc_cookie). The rest
// of the app asks this module, never the library: analytics loads only when allowed.

type Listener = (analyticsAllowed: boolean) => void;
const listeners = new Set<Listener>();

const ANALYTICS_TEXT =
  "Helps us see how people move through booking, including which treatments you look at, " +
  "so we can make it easier. Sent to our analytics tools only, never used for advertising.";

/** Whether the visitor has allowed analytics. False until they choose. */
export const analyticsAllowed = () => CookieConsent.acceptedCategory("analytics");

/** Calls back when the choice is made or changed. Returns an unsubscribe. */
export function onConsentChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Reopens the preferences, for the footer link. */
export const openConsentPreferences = () => CookieConsent.showPreferences();

/**
 * Shows the banner on the first visit and restores the choice after that. Safe to call
 * more than once: the library ignores a second run.
 * `reload` is called when analytics is withdrawn: analytics.js can't be unloaded, so a
 * fresh page is the only way to make sure nothing keeps sending.
 */
export function startConsent(reload: () => void = () => window.location.reload()) {
  const notify = () => listeners.forEach((listener) => listener(analyticsAllowed()));

  void CookieConsent.run({
    mode: "opt-in",
    // A wide card along the bottom on desktop (buttons beside the text), full width on a phone.
    // Equal weight: "No thanks" is as easy to pick as "Allow cookies", as consent rules expect.
    guiOptions: {
      consentModal: { layout: "cloud inline", position: "bottom center", equalWeightButtons: true, flipButtons: false },
      preferencesModal: { layout: "box", equalWeightButtons: true, flipButtons: false },
    },
    cookie: { name: "cc_cookie", sameSite: "Lax", expiresAfterDays: 182 },
    categories: {
      necessary: { enabled: true, readOnly: true },
      analytics: {},
    },
    onConsent: notify,
    onChange: ({ changedCategories }) => {
      if (changedCategories.includes("analytics") && !analyticsAllowed()) return reload();
      notify();
    },
    language: {
      default: "en",
      translations: {
        en: {
          consentModal: {
            title: "Cookies and analytics",
            description:
              "We use necessary cookies to run booking. With your permission, we'd also like to use analytics: " +
              "it shows us how people move through booking, including which treatments you look at. " +
              "It's never used for advertising.",
            acceptAllBtn: "Allow cookies",
            acceptNecessaryBtn: "No thanks",
            showPreferencesBtn: "Choose",
          },
          preferencesModal: {
            title: "Cookie preferences",
            acceptAllBtn: "Allow cookies",
            acceptNecessaryBtn: "Necessary only",
            savePreferencesBtn: "Save my choice",
            closeIconLabel: "Close",
            sections: [
              {
                title: "Necessary",
                description: "Keeps your booking session, your sign-in and this choice. Always on.",
                linkedCategory: "necessary",
              },
              { title: "Analytics", description: ANALYTICS_TEXT, linkedCategory: "analytics" },
            ],
          },
        },
      },
    },
  });
}
