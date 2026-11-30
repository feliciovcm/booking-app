// A fake of vanilla-cookieconsent, installed for every test in setup.ts: the functions our
// app calls, plus `fakeConsent` to drive it like a visitor clicking the banner.
import type { CookieConsentConfig } from "vanilla-cookieconsent";

const state = {
  config: null as CookieConsentConfig | null,
  runs: 0,
  accepted: new Set<string>(),
  preferencesShown: 0,
};

export const fakeConsent = {
  state,
  reset() {
    state.config = null;
    state.runs = 0;
    state.accepted = new Set();
    state.preferencesShown = 0;
  },
  /** The visitor saves a choice in the banner, e.g. ["necessary", "analytics"]. */
  choose(categories: string[]) {
    const before = new Set(state.accepted);
    state.accepted = new Set(categories);
    const cookie = { categories } as never;
    const changed = ["necessary", "analytics"].filter((c) => before.has(c) !== state.accepted.has(c));
    if (before.size === 0) state.config?.onConsent?.({ cookie });
    else if (changed.length) state.config?.onChange?.({ cookie, changedCategories: changed, changedServices: {} });
  },
};

export async function run(config: CookieConsentConfig) {
  state.runs++;
  // Like the real one: a second run() is ignored.
  if (state.config) return;
  state.config = config;
}
export const acceptedCategory = (name: string) => state.accepted.has(name);
export const showPreferences = () => {
  state.preferencesShown++;
};
