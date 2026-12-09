import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anonymousId } from "../../lib/analytics";
import { fakeAuth } from "../helpers/fake-auth";
import { installFakeBooking } from "../helpers/fake-booking";
import { fakeSegment } from "../helpers/fake-segment";
import { renderAt } from "../helpers/render";

// Hoisted with vi.mock, so it's read from the helper inside the factory.
const { fakeAvailabilityQuery } = await vi.hoisted(async () => await import("../helpers/fake-booking"));
vi.mock("../../lib/supabase", async () => ({
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  supabase: {
    auth: (await import("../helpers/fake-auth")).fakeAuth,
    from: (table: string) =>
      table === "consult_requests"
        ? { insert: async () => ({ error: null }) }
        : table === "availability_snapshot"
          ? fakeAvailabilityQuery()
          : {
            select: () => ({
              order: async () => ({
                data:
                  table === "treatments"
                    ? [{ id: "t1", slug: "prp", name: "PRP Hair Restoration", description: "", price_cents: 49500, session_count: 3 }]
                    : [{ id: "l1", slug: "noho", name: "NYC Noho", address: "304 Mulberry St", timezone: "America/New_York" }],
                error: null,
              }),
            }),
          },
  },
}));

const tracks = () => fakeSegment.callsOf("track");

beforeEach(() => {
  fakeAuth.reset();
  installFakeBooking();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("browser analytics", () => {
  it("loads Segment once on startup with the browser key, and names each page per the plan", async () => {
    renderAt("/book/services");
    await waitFor(() => expect(fakeSegment.callsOf("page")).toEqual([["Choose Treatment"]]));
    expect(fakeSegment.state.loads).toEqual([{ writeKey: "wk_browser_test" }]);

    await userEvent.click(await screen.findByRole("button", { name: /PRP Hair Restoration/ }));
    await waitFor(() => expect(fakeSegment.callsOf("page")).toEqual([["Choose Treatment"], ["Choose Clinic"]]));
    expect(fakeSegment.state.loads).toHaveLength(1);
  });

  it("sends nothing without a browser write key", async () => {
    vi.stubEnv("VITE_SEGMENT_WRITE_KEY", "");
    renderAt("/book/services");
    await screen.findByRole("button", { name: /PRP Hair Restoration/ });
    expect(fakeSegment.state.loads).toEqual([]);
  });

  it("sends the funnel events with the treatment", async () => {
    renderAt("/book/services");
    await userEvent.click(await screen.findByRole("button", { name: /PRP Hair Restoration/ }));
    await userEvent.click(await screen.findByRole("button", { name: /NYC Noho/ }));

    await waitFor(() =>
      expect(tracks()).toEqual([
        ["Treatment Selected", { treatment: "prp" }],
        ["Clinic Selected", { treatment: "prp", location: "noho" }],
      ]),
    );
  });

  it("sends Time Held once the hold succeeds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-24T15:00:00Z"));
    renderAt("/book/slot?service=prp&location=noho&date=2026-11-25");
    const nine = await screen.findByRole("button", { name: "9:00 AM" });
    await waitFor(() => expect(nine).toBeEnabled()); // holding needs the vendor session
    await userEvent.click(nine);
    await waitFor(() => expect(tracks()).toContainEqual(["Time Held", { treatment: "prp", location: "noho" }]));
  });

  it("sends Consult Requested when the free consult form goes through", async () => {
    renderAt("/book/call");
    await userEvent.type(await screen.findByLabelText(/^Full name/), "Avery Quinn");
    await userEvent.type(screen.getByLabelText(/^Phone/), "2125550123");
    await userEvent.click(screen.getByRole("button", { name: /Request/ }));
    await waitFor(() => expect(tracks()).toContainEqual(["Consult Requested", {}]));
  });

  it("identifies a signed-in user by id only (no email), sends Signed In, and resets on sign-out", async () => {
    renderAt("/sign-in");
    await userEvent.type(await screen.findByLabelText(/^Email/), "avery@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    await userEvent.type(await screen.findByLabelText("Code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(fakeSegment.callsOf("identify")).toEqual([["u-avery@example.com"]]));
    expect(tracks()).toContainEqual(["Signed In", {}]);

    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(fakeSegment.callsOf("reset")).toHaveLength(1));
  });

  it("gives checkout Segment's anonymousId once loaded", async () => {
    renderAt("/book/services");
    await waitFor(() => expect(fakeSegment.state.loads).toHaveLength(1));
    expect(await anonymousId()).toBe("anon-123");
  });

  it("gives up on the anonymousId when Segment is blocked, so checkout never waits on it", async () => {
    fakeSegment.state.blocked = true;
    renderAt("/book/services");
    await waitFor(() => expect(fakeSegment.state.loads).toHaveLength(1));
    const started = Date.now();
    expect(await anonymousId(50)).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("strips the treatment from every URL Segment would send, on page and track events", async () => {
    renderAt("/book/services");
    await waitFor(() => expect(fakeSegment.state.middleware).toHaveLength(1));

    const sent = await fakeSegment.throughMiddleware({
      type: "page",
      properties: { url: "https://app.test/book/slot?service=prp&location=noho", path: "/book/slot", search: "?service=prp&location=noho" },
      context: {
        page: {
          url: "https://app.test/book/slot?service=prp&location=noho&utm_source=ig",
          path: "/book/slot",
          search: "?service=prp&location=noho&utm_source=ig",
          referrer: "https://app.test/book/location?service=prp",
        },
      },
    });
    expect(sent).toEqual({
      type: "page",
      properties: { url: "https://app.test/book/slot?location=noho", path: "/book/slot", search: "?location=noho" },
      context: {
        page: {
          url: "https://app.test/book/slot?location=noho&utm_source=ig",
          path: "/book/slot",
          search: "?location=noho&utm_source=ig",
          referrer: "https://app.test/book/location",
        },
      },
    });
  });
});
