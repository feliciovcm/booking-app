import { describe, expect, it } from "vitest";
import { pageName, withoutTreatment } from "../../lib/tracking-plan";

describe("tracking plan (browser)", () => {
  it("names each tracked route as the plan says, and skips the rest", () => {
    expect(pageName("/book/slot")).toBe("Choose Time");
    expect(pageName("/my-bookings")).toBe("My Bookings");
    expect(pageName("/somewhere-else")).toBeNull();
  });

  it("removes the treatment from URLs, absolute or relative, keeping everything else", () => {
    expect(withoutTreatment("https://start.greatmany.com/book/slot?service=prp&location=noho&utm_source=ig")).toBe(
      "https://start.greatmany.com/book/slot?location=noho&utm_source=ig",
    );
    expect(withoutTreatment("/book/slot?location=noho&service=prp")).toBe("/book/slot?location=noho");
    expect(withoutTreatment("/book/services")).toBe("/book/services");
    expect(withoutTreatment("?service=prp")).toBe("/");
  });
});
