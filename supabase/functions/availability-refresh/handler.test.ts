// @vitest-environment node
// The snapshot refresh in memory: what it asks the vendor, what it saves, and how it
// copes with a slow or failing vendor.
import { describe, expect, it } from "vitest";
import { createHandler, DAYS, type Deps, type Pair, type SnapshotDay, type SnapshotStore } from "./handler.ts";

const SECRET = "cron-secret-for-tests";
const NOW = Date.parse("2026-12-02T15:00:00Z"); // 10:00 AM in New York

const pair = (id: string, extra: Partial<Pair> = {}): Pair => ({
  locationId: `loc-${id}`,
  treatmentId: "prp",
  timezone: "America/New_York",
  provider: "boulevard",
  vendorLocationId: `vendor-${id}`,
  vendorServiceId: "svc-prp",
  ...extra,
});

function setup({ pairs = [pair("a")], overrides = {} as Partial<Deps>, clock = { t: NOW } } = {}) {
  const saved: { pair: Pair; days: SnapshotDay[]; fetchedAt: string }[] = [];
  const deletedBefore: string[] = [];
  const calls: string[] = [];
  const deferred: Promise<unknown>[] = [];
  const logs: Record<string, unknown>[] = [];
  const line = (l: string) => logs.push(JSON.parse(l));
  const store: SnapshotStore = {
    pairs: async () => pairs,
    save: async (p, days, fetchedAt) => void saved.push({ pair: p, days, fetchedAt }),
    deleteBefore: async (date) => void deletedBefore.push(date),
  };
  const handler = createHandler({
    cronSecret: SECRET,
    store,
    providers: {
      boulevard: () => ({
        startSession: async (vendorLocationId) => {
          calls.push(`start ${vendorLocationId}`);
          if (vendorLocationId === "vendor-broken") throw new Error("vendor down");
          return { sessionId: `cart-${vendorLocationId}` };
        },
        availableDates: async (_s, from, to) => {
          calls.push(`dates ${from}..${to}`);
          return ["2026-12-02", "2026-12-04"];
        },
        availableTimes: async (_s, date) => {
          calls.push(`times ${date}`);
          clock.t += 1000; // each vendor call takes a second
          return [{ id: `vendor-time-${date}`, start: `${date}T17:00:00.000Z` }];
        },
      }),
    },
    defer: (work) => deferred.push(work),
    now: () => clock.t,
    sink: { log: line, warn: line, error: line },
    ...overrides,
  });
  const run = async (headers: Record<string, string> = { "x-cron-secret": SECRET }) => {
    const res = await handler(new Request("http://localhost/functions/v1/availability-refresh", { method: "POST", headers }));
    await Promise.all(deferred);
    return res;
  };
  return { run, saved, deletedBefore, calls, logs };
}

describe("availability-refresh", () => {
  it("only runs for the cron secret, and replies before doing the work", async () => {
    const { run, calls } = setup();
    expect((await run({})).status).toBe(401);
    expect(calls).toEqual([]);
    expect((await run()).status).toBe(202);
    expect(calls.length).toBeGreaterThan(0);
  });

  it("saves two weeks in the clinic's dates, empty days included, without vendor ids", async () => {
    const { run, saved, calls } = setup();
    await run();
    expect(calls).toEqual(["start vendor-a", "dates 2026-12-02..2026-12-15", "times 2026-12-02", "times 2026-12-04"]); // one query at a time, only open days
    expect(saved).toHaveLength(1);
    const { days } = saved[0];
    expect(days).toHaveLength(DAYS);
    expect(days[0]).toEqual({ date: "2026-12-02", times: [{ start: "2026-12-02T17:00:00.000Z" }] });
    expect(days[1]).toEqual({ date: "2026-12-03", times: [] });
    expect(JSON.stringify(days)).not.toContain("vendor-time");
  });

  it("keeps going when the vendor fails for one pair, leaving that pair's old rows alone", async () => {
    const { run, saved, logs } = setup({ pairs: [pair("broken"), pair("b")] });
    await run();
    expect(saved.map((s) => s.pair.locationId)).toEqual(["loc-b"]);
    expect(logs).toContainEqual(expect.objectContaining({ msg: "refresh failed", locationId: "loc-broken" }));
    expect(logs).toContainEqual(expect.objectContaining({ msg: "refresh finished", refreshed: 1, failed: 1 }));
  });

  it("stops at its time budget, so the next run picks up the rest", async () => {
    const { run, saved, logs } = setup({ pairs: [pair("a"), pair("b"), pair("c")], overrides: { budgetMs: 1500 } });
    await run();
    expect(saved.map((s) => s.pair.locationId)).toEqual(["loc-a"]); // two vendor seconds per pair
    expect(logs).toContainEqual(expect.objectContaining({ msg: "refresh finished", refreshed: 1, skipped: 2 }));
  });

  it("drops days that have passed", async () => {
    const { run, deletedBefore } = setup();
    await run();
    expect(deletedBefore).toEqual(["2026-12-01"]);
  });
});
