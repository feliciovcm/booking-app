import { useState } from "react";
import { Link, Navigate } from "react-router";
import { BookingApiError, type SnapshotTime } from "../../api/booking";
import { track } from "../../hooks/analytics";
import { useAvailability, useBookingSession, useHold } from "../../hooks/booking";
import { useLocations, useTreatments } from "../../hooks/catalog";
import { addDays, formatDay, formatTime, minutesUntil, periodOf, todayIn, type DayPeriod } from "../../utils/time";
import { QueryState } from "../../components/QueryState";
import { useFunnel } from "../../hooks/funnel";
import { stepUrl } from "../../routes/funnel";

const DAYS_SHOWN = 14;
const PERIODS: { value: DayPeriod; label: string }[] = [
  { value: "morning", label: "Morning" },
  { value: "afternoon", label: "Afternoon" },
  { value: "evening", label: "Evening" },
];

export function SlotStep() {
  const treatments = useTreatments();
  const locations = useLocations();
  const { params } = useFunnel();
  const [period, setPeriod] = useState<DayPeriod | "any">("any");

  const treatment = treatments.data?.find((t) => t.slug === params.service);
  const location = locations.data?.find((l) => l.slug === params.location);
  // Only start a vendor session for a real treatment at a real clinic. It's needed to hold
  // a time; the days and times themselves come from the snapshot, in parallel.
  const session = useBookingSession(treatment?.slug, location?.slug);

  const timeZone = location?.timezone ?? "UTC";
  const from = todayIn(timeZone);
  const days = useAvailability(location?.id, treatment?.id, from, addDays(from, DAYS_SHOWN - 1));
  const hold = useHold(session);

  if (!params.service) return <Navigate to={stepUrl("services", {})} replace />;
  if (!params.location) return <Navigate to={stepUrl("location", params)} replace />;
  // Same guards as earlier steps: an unknown slug (old link, typo) goes back to where it's chosen.
  if (treatments.isSuccess && !treatment) return <Navigate to={stepUrl("services", {})} replace />;
  if (locations.isSuccess && !location) return <Navigate to={stepUrl("location", { service: params.service })} replace />;

  const pick = (time: SnapshotTime) =>
    hold.mutate(time, {
      onSuccess: () => track("Time Held", { treatment: params.service!, location: params.location! }),
    });
  const heldDay = hold.data && todayIn(timeZone, new Date(hold.data.start));

  return (
    <>
      <h1>When would you like to come in?</h1>
      <p className="muted">
        {treatment?.name} at {location?.name}
        {location && ` · times shown in ${location.timezone}`}
      </p>

      <div className="segmented" role="group" aria-label="Time of day">
        {[{ value: "any" as const, label: "Any time" }, ...PERIODS].map((p) => (
          <button key={p.value} type="button" className={period === p.value ? "selected" : ""} aria-pressed={period === p.value} onClick={() => setPeriod(p.value)}>
            {p.label}
          </button>
        ))}
      </div>

      {session.isError ? <BookingProblem error={session.error} retry={() => session.refetch()} /> : <QueryState query={days} label="available days" />}

      {days.data?.length === 0 && (
        // The snapshot has no rows for this pair yet (a new clinic, or the job is catching up).
        <div className="card" role="status">
          <p>We're still loading this clinic's calendar. It usually takes a minute or two, and this page will update on its own.</p>
          <Link to="/book/call" className="button secondary">
            Request a call instead
          </Link>
        </div>
      )}

      {days.data && days.data.length > 0 && days.data.every((d) => d.times.length === 0) && (
        <div className="card">
          <p>No openings in the next two weeks.</p>
          <Link to="/book/call" className="button secondary">
            Request a call instead
          </Link>
        </div>
      )}

      {days.data?.some((d) => d.times.length > 0) &&
        days.data.map(({ date, times }) => {
          const shown = times.filter((t) => period === "any" || periodOf(t.start, timeZone) === period);
          if (shown.length === 0) {
            return (
              <section key={date} className="card day day-empty">
                <h2>{formatDay(date)}</h2>
                <span className="tag">No times this day</span>
              </section>
            );
          }
          return (
            <section key={date} className="card day">
              <h2>{formatDay(date)}</h2>
              {PERIODS.map(({ value, label }) => {
                const starts = shown.filter((t) => periodOf(t.start, timeZone) === value);
                if (starts.length === 0) return null;
                return (
                  <div key={value}>
                    <p className="period">{label}</p>
                    <ul className="times" aria-label={`${label} times on ${formatDay(date)}`}>
                      {starts.map(({ start }) => (
                        <li key={start}>
                          <button
                            type="button"
                            className={`chip${hold.variables?.start === start ? " selected" : ""}`}
                            // Holding needs the vendor session; it's usually ready long before a click.
                            disabled={hold.isPending || !session.isSuccess}
                            onClick={() => pick({ date, start })}
                          >
                            {formatTime(start, timeZone)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </section>
          );
        })}

      {(hold.isPending || hold.isError || hold.data) && (
        // Stays in view at the bottom: the visitor may have picked a time far down the list.
        <section className="card highlight hold-bar" aria-live="polite">
          {hold.isPending && <p className="muted">Holding your time…</p>}
          {hold.isError && <BookingProblem error={hold.error} />}
          {hold.data && heldDay && (
            <>
              <p className="eyebrow">Held for you</p>
              <h2>
                {formatDay(heldDay)} at {formatTime(hold.data.start, timeZone)}
              </h2>
              {/* A duration, not a clock time: "until 3:58 AM" in the clinic's zone confuses visitors elsewhere. */}
              <p className="muted">We'll keep this time for you for {minutesUntil(hold.data.expiresAt)} minutes.</p>
              <Link to={stepUrl("checkout", { ...params, date: heldDay })} className="button">
                Continue
              </Link>
            </>
          )}
        </section>
      )}
    </>
  );
}

// The server's message is written for visitors, so show it; add a way forward when there is one.
function BookingProblem({ error, retry }: { error: Error; retry?: () => void }) {
  const code = error instanceof BookingApiError ? error.code : "UNKNOWN";
  return (
    <div className="error" role="alert">
      <p>{error.message}</p>
      {code === "NOT_BOOKABLE" && <Link to="/book/call">Request a call instead</Link>}
      {retry && code !== "NOT_BOOKABLE" && (
        <button type="button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
