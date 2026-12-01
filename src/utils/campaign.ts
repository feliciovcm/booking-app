// The campaign (utm_*) a visitor landed with, kept for this tab. The funnel's later URLs
// don't carry utm_*, so checkout reads it from here for the server's Booking Completed.
// First touch wins: a later page with other utm_* doesn't replace it.

export type Campaign = Partial<Record<"source" | "medium" | "name" | "term" | "content", string>>;

const KEY = "landing-campaign";
// Segment's campaign names: utm_campaign is "name".
const FIELDS: [utm: string, field: keyof Campaign][] = [
  ["utm_source", "source"],
  ["utm_medium", "medium"],
  ["utm_campaign", "name"],
  ["utm_term", "term"],
  ["utm_content", "content"],
];

export function captureCampaign(search: string) {
  try {
    if (sessionStorage.getItem(KEY)) return;
    const params = new URLSearchParams(search);
    const campaign: Campaign = {};
    for (const [utm, field] of FIELDS) {
      const value = params.get(utm);
      if (value) campaign[field] = value.slice(0, 200);
    }
    if (Object.keys(campaign).length) sessionStorage.setItem(KEY, JSON.stringify(campaign));
  } catch {
    // Storage disabled: no campaign, nothing breaks.
  }
}

export function storedCampaign(): Campaign | undefined {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Campaign) : undefined;
  } catch {
    return undefined;
  }
}
