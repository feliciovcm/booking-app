// @vitest-environment node
import { describe, expect, it } from "vitest";
import { messageIdFor } from "./tracking-plan.ts";

describe("messageIdFor", () => {
  it("gives one id per booking for events that happen once, so Segment counts them once", () => {
    expect(messageIdFor("Booking Completed", "b1")).toBe("booking-completed:b1");
    expect(messageIdFor("Booking Completed", "b1")).toBe(messageIdFor("Booking Completed", "b1"));
    expect(messageIdFor("Booking Cancelled", "b1")).toBe("booking-cancelled:b1");
  });

  it("tells repeated events apart by a discriminator (each reschedule is its own event)", () => {
    const first = messageIdFor("Booking Rescheduled", "b1", "2026-11-24T12:00:00.000Z");
    const second = messageIdFor("Booking Rescheduled", "b1", "2026-11-24T12:05:00.000Z");
    expect(first).toBe("booking-rescheduled:b1:2026-11-24T12:00:00.000Z");
    expect(first).not.toBe(second);
  });
});
