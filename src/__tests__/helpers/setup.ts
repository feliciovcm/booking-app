import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { resetAnalyticsForTests } from "../../lib/analytics";
import { fakeConsent } from "./fake-consent";
import { fakeSegment } from "./fake-segment";

// The cookie banner and Segment are faked everywhere: no test injects the real banner or
// loads analytics.js. Nothing is sent unless a test gives consent (fakeConsent.choose).
vi.mock("vanilla-cookieconsent", () => import("./fake-consent"));
vi.mock("@segment/analytics-next", () => import("./fake-segment"));

beforeEach(() => vi.stubEnv("VITE_SEGMENT_WRITE_KEY", "wk_browser_test"));

afterEach(() => {
  cleanup();
  fakeConsent.reset();
  fakeSegment.reset();
  resetAnalyticsForTests();
  vi.unstubAllEnvs();
});
