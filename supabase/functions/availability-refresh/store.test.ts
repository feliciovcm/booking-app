import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createSnapshotStore } from "./store.ts";

// Just enough of supabase-js for pairs(): from(table).select(...) and an optional .eq(...).
function fakeAdmin(tables: Record<string, unknown[]>) {
  const result = (data: unknown[]) => {
    const done = Promise.resolve({ data, error: null });
    return Object.assign(done, { eq: () => done });
  };
  return { from: (table: string) => ({ select: () => result(tables[table] ?? []) }) } as unknown as SupabaseClient;
}

const location = (id: string) => ({
  id,
  timezone: "America/New_York",
  location_provider_mappings: { provider: "boulevard", provider_location_id: `loc_${id}` },
});

describe("createSnapshotStore().pairs", () => {
  it("orders pairs by their last refresh, not by their oldest row", async () => {
    const store = createSnapshotStore(
      fakeAdmin({
        locations: [location("atl"), location("noho")],
        service_provider_mappings: [{ treatment_id: "prp", provider: "boulevard", provider_service_id: "svc_prp" }],
        availability_snapshot: [
          // atl was refreshed a minute ago, but keeps yesterday's row from a fetch the day before.
          { location_id: "atl", treatment_id: "prp", fetched_at: "2026-12-02T05:00:00Z" },
          { location_id: "atl", treatment_id: "prp", fetched_at: "2026-12-03T19:39:00Z" },
          // noho hasn't been refreshed since this morning.
          { location_id: "noho", treatment_id: "prp", fetched_at: "2026-12-03T04:53:00Z" },
        ],
      }),
    );

    const pairs = await store.pairs();
    expect(pairs.map((p) => p.locationId)).toEqual(["noho", "atl"]);
  });

  it("puts a pair that was never fetched first", async () => {
    const store = createSnapshotStore(
      fakeAdmin({
        locations: [location("atl"), location("dc")],
        service_provider_mappings: [{ treatment_id: "prp", provider: "boulevard", provider_service_id: "svc_prp" }],
        availability_snapshot: [{ location_id: "atl", treatment_id: "prp", fetched_at: "2026-12-03T04:53:00Z" }],
      }),
    );

    const pairs = await store.pairs();
    expect(pairs.map((p) => p.locationId)).toEqual(["dc", "atl"]);
  });
});
