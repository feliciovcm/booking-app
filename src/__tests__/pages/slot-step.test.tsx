import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeBooking } from "../helpers/fake-booking";
import { renderAt } from "../helpers/render";

// Catalog reads come from a fake supabase client; booking calls go to a fake `booking`
// function behind global fetch.
vi.mock("../../lib/supabase", async () => {
  const { fakeAvailabilityQuery } = await import("../helpers/fake-booking");
  return {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  supabase: {
    // Signed out: the header reads the session.
    auth: (await import("../helpers/fake-auth")).fakeAuth,
    from: (table: string) =>
      table === "availability_snapshot"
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
  };
});

let fake: ReturnType<typeof installFakeBooking>;
const SLOT_URL = "/book/slot?service=prp&location=noho";
const calls = (action: string) => fake.state.calls.filter((c) => c.action === action);

beforeEach(() => {
  // Only Date is faked: "today" is fixed, timers stay real for React and Testing Library.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T15:00:00Z")); // 10:00 AM in New York
  sessionStorage.clear();
  fake = installFakeBooking();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A time button, once the vendor session is ready (holding needs it). */
const time = async (name: string) => {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
};

describe("SlotStep", () => {
  it("lists every day with its times from the snapshot, without asking the vendor", async () => {
    renderAt(SLOT_URL);
    const morning = await screen.findByRole("list", { name: "Morning times on Wed, Nov 25" });
    expect(within(morning).getAllByRole("button").map((b) => b.textContent)).toEqual(["9:00 AM", "10:00 AM"]); // clinic time
    expect(screen.getByText("No times this day")).toBeInTheDocument(); // Nov 26 is full

    // One vendor session (to hold a time later), and no vendor availability queries at all.
    await waitFor(() => expect(calls("start")).toHaveLength(1));
    expect(calls("start")[0].body).toEqual({ action: "start", location: "noho", service: "prp" });
    expect(calls("dates")).toHaveLength(0);
    expect(calls("times")).toHaveLength(0);

    const { headers } = calls("start")[0];
    expect(headers.get("apikey")).toBe("sb_publishable_test");
    expect(headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("hides times that already passed today, even if the snapshot still has them", async () => {
    fake.state.times["2026-11-24"] = [
      { id: "p1", start: "2026-11-24T14:00:00.000Z" }, // 9:00 AM in New York, an hour ago
      { id: "p2", start: "2026-11-24T16:00:00.000Z" }, // 11:00 AM, still ahead
    ];
    renderAt(SLOT_URL);
    const today = await screen.findByRole("list", { name: "Morning times on Tue, Nov 24" });
    expect(within(today).getAllByRole("button").map((b) => b.textContent)).toEqual(["11:00 AM"]);
  });

  it("filters by time of day, saying when a day has none", async () => {
    fake.state.times["2026-11-26"] = [{ id: "t3", start: "2026-11-26T19:00:00.000Z" }]; // 2:00 PM in New York
    renderAt(SLOT_URL);
    await screen.findByRole("list", { name: "Afternoon times on Thu, Nov 26" });

    await userEvent.click(screen.getByRole("button", { name: "Afternoon" }));
    expect(screen.getByRole("button", { name: "Afternoon" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "9:00 AM" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2:00 PM" })).toBeInTheDocument();
    expect(screen.getAllByText("No times this day")).toHaveLength(1); // Nov 25 only has mornings

    await userEvent.click(screen.getByRole("button", { name: "Evening" }));
    expect(screen.getAllByText("No times this day")).toHaveLength(2);
  });

  it("holds a time by its day and start, and says for how long", async () => {
    renderAt(SLOT_URL);
    await userEvent.click(await time("9:00 AM"));
    expect(await screen.findByRole("heading", { name: "Wed, Nov 25 at 9:00 AM" })).toBeInTheDocument();
    expect(screen.getByText("We'll keep this time for you for 30 minutes.")).toBeInTheDocument();
    expect(calls("hold")[0].body).toEqual({ action: "hold", sessionId: "fake|s1", date: "2026-11-25", start: "2026-11-25T14:00:00.000Z" });
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute("href", "/book/checkout?service=prp&location=noho&date=2026-11-25");
  });

  it("explains when the snapshot was stale and someone else got the time, and takes it off the page", async () => {
    renderAt(SLOT_URL);
    const nine = await time("9:00 AM");
    fake.state.taken.add("t1"); // booked since the snapshot was taken
    await userEvent.click(nine);

    expect(await screen.findByRole("alert")).toHaveTextContent("That time was just taken. Please pick another.");
    await waitFor(() => expect(screen.queryByRole("button", { name: "9:00 AM" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "10:00 AM" })).toBeInTheDocument();
  });

  it("starts a new session when the old one expired", async () => {
    sessionStorage.setItem("booking-session:prp:noho", "fake|old");
    fake.state.next.hold = [fake.error(409, "SESSION_EXPIRED")];
    renderAt(SLOT_URL);

    await userEvent.click(await time("9:00 AM"));
    await waitFor(() => expect(sessionStorage.getItem("booking-session:prp:noho")).toBe("fake|s1"));
    expect(calls("hold")[0].body).toMatchObject({ sessionId: "fake|old" });
  });

  it("reuses the session after a refresh instead of starting another", async () => {
    const first = renderAt(SLOT_URL);
    await time("9:00 AM");
    first.unmount();

    renderAt(SLOT_URL);
    await time("9:00 AM");
    expect(calls("start")).toHaveLength(1);
  });

  it("retries when the booking service is briefly unavailable", async () => {
    fake.state.next.start = [fake.error(503, "UNAVAILABLE")];
    renderAt(SLOT_URL);
    await waitFor(() => expect(calls("start")).toHaveLength(2), { timeout: 3000 });
    await time("9:00 AM");
  });

  it("offers a call when the treatment can't be booked online here", async () => {
    fake.state.next.start = [fake.error(404, "NOT_BOOKABLE", "This treatment can't be booked online at this clinic.")];
    renderAt(SLOT_URL);
    expect(await screen.findByRole("alert")).toHaveTextContent("This treatment can't be booked online at this clinic.");
    expect(screen.getByRole("link", { name: "Request a call instead" })).toHaveAttribute("href", "/book/call");
  });

  it("offers a call when there are no openings", async () => {
    fake.state.times = { "2026-11-25": [], "2026-11-26": [] };
    renderAt(SLOT_URL);
    expect(await screen.findByText("No openings in the next two weeks.")).toBeInTheDocument();
  });

  it("says the calendar is still loading when the snapshot has no rows yet, not that there are no openings", async () => {
    fake.state.times = {};
    renderAt(SLOT_URL);
    expect(await screen.findByText(/still loading this clinic's calendar/)).toBeInTheDocument();
    expect(screen.queryByText("No openings in the next two weeks.")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request a call instead" })).toHaveAttribute("href", "/book/call");
  });
});
