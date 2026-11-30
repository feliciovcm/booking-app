import { Link } from "react-router";
import { useTreatments } from "../../hooks/catalog";
import { QueryState } from "../../components/QueryState";
import { track } from "../../hooks/analytics";
import { useFunnel } from "../../hooks/funnel";
import { formatPrice } from "../../utils/format";

export function ServiceStep() {
  const treatments = useTreatments();
  const { params, goTo } = useFunnel();

  return (
    <>
      <section className="card highlight">
        <p className="eyebrow">Most popular · Free</p>
        <h2>Free consultation</h2>
        <p className="muted">FollicleScan scalp analysis with a clinician. Every treatment starts here.</p>
        <Link to="/book/call" className="button secondary">
          Prefer to talk? Free 15-min call
        </Link>
      </section>

      <h1>Book a treatment</h1>
      <QueryState query={treatments} label="treatments" />

      <ul className="options">
        {treatments.data?.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              className={`option${params.service === t.slug ? " selected" : ""}`}
              onClick={() => {
                track("Treatment Selected", { treatment: t.slug });
                goTo("location", { service: t.slug, date: undefined });
              }}
            >
              <span className="option-title">{t.name}</span>
              <span className="option-meta">
                {formatPrice(t.price_cents)}/session · {t.session_count} sessions
              </span>
              <span className="muted">{t.description}</span>
            </button>
          </li>
        ))}
      </ul>

      <p className="muted small">$0 due today · HSA/FSA accepted</p>
    </>
  );
}
