import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { fakeConsent } from "./fake-consent";

// The cookie banner is faked everywhere, so no test injects the real one into the DOM.
vi.mock("vanilla-cookieconsent", () => import("./fake-consent"));

afterEach(() => {
  cleanup();
  fakeConsent.reset();
});
