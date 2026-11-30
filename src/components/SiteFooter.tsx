import { openConsentPreferences } from "../lib/consent";

/** On every page: the way back into the cookie choice, as consent rules expect. */
export function SiteFooter() {
  return (
    <footer className="footer">
      <button type="button" className="header-action" onClick={openConsentPreferences}>
        Cookie preferences
      </button>
    </footer>
  );
}
