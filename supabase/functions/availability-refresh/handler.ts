// Fills availability_snapshot: for each bookable clinic and treatment, every day of the
// next two weeks with its times. pg_cron calls it every minute (see the migrations).
//
// Boulevard asks for one availability query at a time, so this walks one pair, then one
// day, at a time. Runs are short on purpose: the edge runtime cut a long background run
// off after about 18 s (every request then failed with NETWORK). So a run starts no new
// pair after its budget, and the stalest pairs go first: one or two pairs a minute,
// every pair refreshed every few minutes. If the vendor fails for a pair, its old rows
// stay (fetched_at shows their age) and the next run tries again.
//
// It replies 202 before working, like webhook-jobs: pg_net gives up after a few seconds.

import type { BookingProvider } from "../_shared/booking-provider.ts";
import { constantTimeEqual } from "../_shared/boulevard-signature.ts";
import { createLogger, requestIdFrom, type Log, type Sink } from "../_shared/log.ts";

export const DAYS = 14;
/** No new pair after this; a pair takes about 8 s against the mock. */
const DEFAULT_BUDGET_MS = 8_000;

/** A clinic and treatment that can be booked online, with the vendor ids to ask for. */
export type Pair = {
  locationId: string;
  treatmentId: string;
  timezone: string;
  provider: string;
  vendorLocationId: string;
  vendorServiceId: string;
};

/** One day of the snapshot. Times are UTC ISO start instants, no vendor ids. */
export type SnapshotDay = { date: string; times: { start: string }[] };

export type SnapshotStore = {
  /** Bookable pairs, the ones with the oldest (or no) snapshot first. */
  pairs(): Promise<Pair[]>;
  /** Replaces these days for the pair, stamped with fetchedAt. */
  save(pair: Pair, days: SnapshotDay[], fetchedAt: string): Promise<void>;
  /** Drops days before this date (YYYY-MM-DD): they can't be booked any more. */
  deleteBefore(date: string): Promise<void>;
};

export type Deps = {
  cronSecret: string;
  store: SnapshotStore;
  providers: Record<string, (log: Log) => Pick<BookingProvider, "startSession" | "availableDates" | "availableTimes">>;
  defer: (work: Promise<unknown>) => void;
  budgetMs?: number;
  now?: () => number;
  sink?: Sink;
};

/** The clinic's local date, YYYY-MM-DD. */
export const todayIn = (timeZone: string, now: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));

export const addDays = (date: string, days: number) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export function createHandler(deps: Deps): (req: Request) => Promise<Response> {
  return async (req) => {
    const log = createLogger("availability-refresh", requestIdFrom(req), deps.sink);
    const reply = (status: number, outcome: string) => new Response(JSON.stringify({ outcome }), { status, headers: { "content-type": "application/json" } });

    if (req.method !== "POST") return reply(405, "METHOD_NOT_ALLOWED");
    if (!constantTimeEqual(req.headers.get("x-cron-secret") ?? "", deps.cronSecret)) {
      log.warn("refresh refused", { status: 401 });
      return reply(401, "UNAUTHORIZED");
    }

    deps.defer(refresh(deps, log));
    return reply(202, "STARTED");
  };
}

async function refresh(deps: Deps, log: Log): Promise<void> {
  const now = deps.now ?? Date.now;
  const started = now();
  const budget = deps.budgetMs ?? DEFAULT_BUDGET_MS;
  const summary = { refreshed: 0, failed: 0, skipped: 0 };

  try {
    const pairs = await deps.store.pairs();
    for (const pair of pairs) {
      if (now() - started > budget) {
        summary.skipped = pairs.length - summary.refreshed - summary.failed;
        break;
      }
      const make = deps.providers[pair.provider];
      if (!make) continue;
      try {
        await deps.store.save(pair, await fetchDays(make(log), pair, now()), new Date(now()).toISOString());
        summary.refreshed++;
      } catch (error) {
        summary.failed++;
        log.warn("refresh failed", { locationId: pair.locationId, treatmentId: pair.treatmentId, errorName: error instanceof Error ? error.name : typeof error });
      }
    }
    // Yesterday in the westernmost clinic is still "today" somewhere; one day of slack is enough.
    await deps.store.deleteBefore(addDays(new Date(now()).toISOString().slice(0, 10), -1));
  } catch (error) {
    log.error("refresh run failed", { errorName: error instanceof Error ? error.name : typeof error });
  }
  log.info("refresh finished", { ...summary, ms: now() - started });
}

/** Every day of the window, empty days included, so the page can say "no times this day". */
async function fetchDays(provider: Pick<BookingProvider, "startSession" | "availableDates" | "availableTimes">, pair: Pair, now: number): Promise<SnapshotDay[]> {
  const from = todayIn(pair.timezone, now);
  const to = addDays(from, DAYS - 1);
  const { sessionId } = await provider.startSession(pair.vendorLocationId, pair.vendorServiceId);
  const open = new Set(await provider.availableDates(sessionId, from, to));
  const days: SnapshotDay[] = [];
  for (let i = 0; i < DAYS; i++) {
    const date = addDays(from, i);
    const times = open.has(date) ? await provider.availableTimes(sessionId, date) : [];
    days.push({ date, times: times.map((t) => ({ start: t.start })) });
  }
  return days;
}
