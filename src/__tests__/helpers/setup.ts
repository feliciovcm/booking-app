import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { resetAnalyticsForTests } from "../../lib/analytics";
import { fakeSegment } from "./fake-segment";

// Segment is faked everywhere: no test loads analytics.js.
vi.mock("@segment/analytics-next", () => import("./fake-segment"));

beforeEach(() => vi.stubEnv("VITE_SEGMENT_WRITE_KEY", "wk_browser_test"));

afterEach(() => {
  cleanup();
  fakeSegment.reset();
  resetAnalyticsForTests();
  vi.unstubAllEnvs();
});
