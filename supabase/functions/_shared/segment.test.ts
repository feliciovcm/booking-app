// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createLogger } from "./log.ts";
import { createSegment, type ServerTrack } from "./segment.ts";

const COMPLETED: ServerTrack<"Booking Completed"> = {
  event: "Booking Completed",
  properties: { booking_id: "b1", treatment: "prp", location: "noho", start: "2026-11-25T15:00:00.000Z", provider: "boulevard", source: "checkout", signed_in: true },
  identity: { userId: "u-avery", anonymousId: "anon-123" },
  fallbackAnonymousId: "booking:b1",
  messageId: "booking-completed:b1",
  campaign: { source: "instagram", medium: "paid" },
};

function setup(respond: () => Promise<Response> = async () => new Response('{"success":true}', { status: 200 }), writeKey = "wk_server_test") {
  const requests: Request[] = [];
  const logs: string[] = [];
  const log = createLogger("test", "r1", { log: (l) => logs.push(l), warn: (l) => logs.push(l), error: (l) => logs.push(l) });
  const segment = createSegment({
    writeKey,
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return respond();
    },
    now: () => new Date("2026-11-24T12:00:00Z"),
  });
  return { segment, requests, logs, log };
}

describe("Segment server sender", () => {
  it("posts to the HTTP Tracking API with the write key as Basic auth (key, empty password)", async () => {
    const { segment, requests, log } = setup();
    await segment.track(COMPLETED, log);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://api.segment.io/v1/track");
    expect(requests[0].method).toBe("POST");
    expect(requests[0].headers.get("authorization")).toBe(`Basic ${btoa("wk_server_test:")}`);
  });

  it("sends the event as the tracking plan defines it, with identity, campaign and a fixed messageId", async () => {
    const { segment, requests, log } = setup();
    await segment.track(COMPLETED, log);
    expect(await requests[0].json()).toEqual({
      event: "Booking Completed",
      properties: COMPLETED.properties,
      userId: "u-avery",
      anonymousId: "anon-123",
      messageId: "booking-completed:b1",
      timestamp: "2026-11-24T12:00:00.000Z",
      context: {
        campaign: { source: "instagram", medium: "paid" },
        library: { name: "great-many-demo-edge", version: "1" },
      },
    });
  });

  it("uses the fallback anonymousId when there's neither a user nor a browser id", async () => {
    const { segment, requests, log } = setup();
    await segment.track({ ...COMPLETED, identity: { userId: null, anonymousId: null }, campaign: undefined }, log);
    const body = await requests[0].json();
    expect(body).not.toHaveProperty("userId");
    expect(body.anonymousId).toBe("booking:b1");
    expect(body.context).not.toHaveProperty("campaign");
  });

  it("puts the email in context.traits when given, where Klaviyo looks for it", async () => {
    const { segment, requests, log } = setup();
    await segment.track({ ...COMPLETED, email: "avery@example.com" }, log);
    expect((await requests[0].json()).context.traits).toEqual({ email: "avery@example.com" });
  });

  it("sends only the userId when there's no browser id: it's enough for Segment", async () => {
    const { segment, requests, log } = setup();
    await segment.track({ ...COMPLETED, identity: { userId: "u-avery", anonymousId: null } }, log);
    expect(await requests[0].json()).not.toHaveProperty("anonymousId");
  });

  it("does nothing without a write key, so Segment stays optional", async () => {
    const { segment, requests, log } = setup(undefined, ""); // an unset secret reads as ""
    await segment.track(COMPLETED, log);
    expect(requests).toEqual([]);
  });

  it("tries once and logs a failure instead of throwing, never logging properties or the key", async () => {
    for (const respond of [async () => new Response("bad", { status: 500 }), async (): Promise<Response> => Promise.reject(new TypeError("fetch failed"))]) {
      const { segment, requests, logs, log } = setup(respond);
      await expect(segment.track(COMPLETED, log)).resolves.toBeUndefined();
      expect(requests).toHaveLength(1);
      const text = logs.join("\n");
      expect(text).toContain('"msg":"segment event not delivered"');
      expect(text).toContain("booking-completed:b1");
      for (const secret of ["prp", "noho", "wk_server_test", "u-avery"]) expect(text).not.toContain(secret);
    }
  });
});
