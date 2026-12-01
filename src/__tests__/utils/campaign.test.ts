import { beforeEach, describe, expect, it } from "vitest";
import { captureCampaign, storedCampaign } from "../../utils/campaign";

beforeEach(() => sessionStorage.clear());

describe("campaign (utm_*)", () => {
  it("keeps the landing page's utm_* in Segment's campaign names", () => {
    captureCampaign("?service=prp&utm_source=instagram&utm_medium=paid&utm_campaign=spring&utm_term=prp&utm_content=reel");
    expect(storedCampaign()).toEqual({ source: "instagram", medium: "paid", name: "spring", term: "prp", content: "reel" });
  });

  it("keeps the first touch: later pages without or with other utm_* don't replace it", () => {
    captureCampaign("?utm_source=instagram");
    captureCampaign("?utm_source=google");
    captureCampaign("?location=noho");
    expect(storedCampaign()).toEqual({ source: "instagram" });
  });

  it("stores nothing for a visit without utm_*, and caps long values", () => {
    captureCampaign("?service=prp");
    expect(storedCampaign()).toBeUndefined();
    captureCampaign(`?utm_source=${"x".repeat(500)}`);
    expect(storedCampaign()?.source).toHaveLength(200);
  });
});
