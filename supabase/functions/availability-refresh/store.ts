// Postgres behind SnapshotStore. Pass a client built with the secret key (service_role):
// the mapping tables are server only, and only the server writes the snapshot.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Pair, SnapshotStore } from "./handler.ts";

type LocationRecord = {
  id: string;
  timezone: string;
  location_provider_mappings: { provider: string; provider_location_id: string } | null;
};
type ServiceRecord = { treatment_id: string; provider: string; provider_service_id: string };

export const createSnapshotStore = (admin: SupabaseClient): SnapshotStore => ({
  async pairs() {
    const locations = await admin.from("locations").select("id, timezone, location_provider_mappings(provider, provider_location_id)").eq("active", true);
    if (locations.error) throw locations.error;
    const services = await admin.from("service_provider_mappings").select("treatment_id, provider, provider_service_id, treatments!inner(active)").eq("treatments.active", true);
    if (services.error) throw services.error;
    const snapshot = await admin.from("availability_snapshot").select("location_id, treatment_id, fetched_at");
    if (snapshot.error) throw snapshot.error;

    // Each pair's last refresh (its newest row); a pair never fetched sorts first. Not the
    // oldest row: yesterday's row isn't rewritten by today's refresh, so it would pin the pair.
    const lastFetch = new Map<string, string>();
    for (const r of snapshot.data as { location_id: string; treatment_id: string; fetched_at: string }[]) {
      const key = `${r.location_id}|${r.treatment_id}`;
      const seen = lastFetch.get(key);
      if (!seen || r.fetched_at > seen) lastFetch.set(key, r.fetched_at);
    }

    const pairs: Pair[] = [];
    for (const l of locations.data as unknown as LocationRecord[]) {
      const vendor = l.location_provider_mappings;
      if (!vendor) continue;
      for (const s of services.data as ServiceRecord[]) {
        if (s.provider !== vendor.provider) continue;
        pairs.push({
          locationId: l.id,
          treatmentId: s.treatment_id,
          timezone: l.timezone,
          provider: vendor.provider,
          vendorLocationId: vendor.provider_location_id,
          vendorServiceId: s.provider_service_id,
        });
      }
    }
    const age = (p: Pair) => lastFetch.get(`${p.locationId}|${p.treatmentId}`) ?? "";
    return pairs.sort((a, b) => age(a).localeCompare(age(b)));
  },
  async save(pair, days, fetchedAt) {
    const rows = days.map((d) => ({ location_id: pair.locationId, treatment_id: pair.treatmentId, date: d.date, times: d.times, fetched_at: fetchedAt }));
    const { error } = await admin.from("availability_snapshot").upsert(rows, { onConflict: "location_id,treatment_id,date" });
    if (error) throw error;
  },
  async deleteBefore(date) {
    const { error } = await admin.from("availability_snapshot").delete().lt("date", date);
    if (error) throw error;
  },
});
