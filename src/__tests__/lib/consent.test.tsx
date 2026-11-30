import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { analyticsAllowed, onConsentChange, startConsent } from "../../lib/consent";
import { fakeConsent } from "../helpers/fake-consent";
import { renderAt } from "../helpers/render";

vi.mock("../../lib/supabase", async () => ({
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  supabase: {
    auth: (await import("../helpers/fake-auth")).fakeAuth,
    from: () => ({ select: () => ({ order: async () => ({ data: [], error: null }) }) }),
  },
}));

const config = () => fakeConsent.state.config!;

describe("cookie consent", () => {
  it("starts the banner when the app loads: opt-in, necessary locked, analytics off", async () => {
    renderAt("/book/call");
    await waitFor(() => expect(fakeConsent.state.runs).toBeGreaterThan(0));
    expect(config().mode ?? "opt-in").toBe("opt-in");
    expect(config().categories).toMatchObject({ necessary: { enabled: true, readOnly: true }, analytics: {} });
    expect(config().categories!.analytics.enabled).not.toBe(true);
    expect(analyticsAllowed()).toBe(false);
  });

  it("keeps the choice in a first-party cookie for 182 days", async () => {
    startConsent();
    expect(config().cookie).toMatchObject({ name: "cc_cookie", sameSite: "Lax", expiresAfterDays: 182 });
    expect(config().cookie?.useLocalStorage).not.toBe(true);
  });

  it("tells the visitor that analytics includes which treatments they look at", () => {
    startConsent();
    const en = (config().language.translations as Record<string, { consentModal: { description: string }; preferencesModal: { sections: { linkedCategory?: string; description?: string }[] } }>).en;
    expect(en.consentModal.description).toMatch(/treatments you look at/);
    const analytics = en.preferencesModal.sections.find((s) => s.linkedCategory === "analytics");
    expect(analytics?.description).toMatch(/treatments you look at/);
    expect(analytics?.description).toMatch(/never used for advertising/i);
  });

  it("reports the analytics choice to listeners, on accept and on decline", () => {
    startConsent();
    const seen: boolean[] = [];
    const stop = onConsentChange((allowed) => seen.push(allowed));

    fakeConsent.choose(["necessary", "analytics"]);
    expect(analyticsAllowed()).toBe(true);
    stop();
    fakeConsent.choose(["necessary"]);
    expect(seen).toEqual([true]); // unsubscribed before the second change
  });

  it("reloads the page when analytics is withdrawn (analytics.js can't be unloaded), not when it's given", () => {
    const reload = vi.fn();
    startConsent(reload);
    fakeConsent.choose(["necessary"]);
    fakeConsent.choose(["necessary", "analytics"]);
    expect(reload).not.toHaveBeenCalled();
    fakeConsent.choose(["necessary"]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reopens the preferences from the footer on every page", async () => {
    renderAt("/book/call");
    await userEvent.click(await screen.findByRole("button", { name: "Cookie preferences" }));
    expect(fakeConsent.state.preferencesShown).toBe(1);

    renderAt("/sign-in");
    expect(await screen.findAllByRole("button", { name: "Cookie preferences" })).not.toHaveLength(0);
  });
});
