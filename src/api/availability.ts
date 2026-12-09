import { supabase } from "../lib/supabase";

/** One day of the snapshot: the clinic's date and its free starts (UTC ISO). */
export type AvailabilityDay = { date: string; times: { start: string }[]; fetchedAt: string };

// Read straight from Postgres, like the catalog: one query for every day in the range.
// The availability-refresh job keeps it a few minutes fresh; holding a time checks live.
export async function fetchAvailability(locationId: string, treatmentId: string, from: string, to: string): Promise<AvailabilityDay[]> {
  const { data, error } = await supabase
    .from("availability_snapshot")
    .select("date, times, fetched_at")
    .eq("location_id", locationId)
    .eq("treatment_id", treatmentId)
    .gte("date", from)
    .lte("date", to)
    .order("date");
  if (error) throw error;
  // The snapshot can be a few minutes old, so today's row may still list times that passed.
  const now = Date.now();
  return data.map((d) => ({
    date: d.date,
    times: (d.times as AvailabilityDay["times"]).filter((t) => Date.parse(t.start) > now),
    fetchedAt: d.fetched_at,
  }));
}
