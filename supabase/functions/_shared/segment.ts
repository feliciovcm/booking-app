// Server-side events to Segment's HTTP Tracking API (docs/tracking-plan.md): booking facts
// from our edge functions, which ad blockers and closed tabs can't drop and visitors can't fake.
//
// One POST per event with the server source's write key (a secret, never a VITE_ variable).
// Like the automations forward: one try with a short timeout, a failure is only logged, and a
// booking never waits on it or fails because of it. The fixed messageId makes a resend safe:
// Segment drops duplicates.

import type { Log } from "./log.ts";
import type { AnalyticsIdentity, Campaign, ServerEventName, ServerEvents } from "./tracking-plan.ts";

export type ServerTrack<E extends ServerEventName = ServerEventName> = {
  event: E;
  properties: ServerEvents[E];
  identity: AnalyticsIdentity;
  /** Used when the visitor has neither a userId nor an anonymousId (Segment was blocked). */
  fallbackAnonymousId: string;
  /** Deterministic (messageIdFor), so the same booking event counts once. */
  messageId: string;
  campaign?: Campaign;
  /** Booking Completed only: lets Klaviyo find or create the profile (docs/tracking-plan.md, rule 3). */
  email?: string;
};

export type Segment = { track<E extends ServerEventName>(input: ServerTrack<E>, log: Log): Promise<void> };

const ENDPOINT = "https://api.segment.io/v1/track";

export function createSegment(config: {
  /** SEGMENT_WRITE_KEY. Unset: nothing is sent. */
  writeKey?: string;
  fetch?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
  /** Override for EU workspaces or a proxy. */
  endpoint?: string;
}): Segment {
  const doFetch = config.fetch ?? fetch;
  const now = config.now ?? (() => new Date());

  return {
    async track({ event, properties, identity, fallbackAnonymousId, messageId, campaign, email }, log) {
      if (!config.writeKey) return;

      // Segment needs userId or anonymousId. Send both when we have both, so Segment joins
      // the anonymous browser visit to the account.
      const anonymousId = identity.anonymousId ?? (identity.userId ? null : fallbackAnonymousId);
      const hasCampaign = campaign && Object.values(campaign).some(Boolean);

      const body = {
        event,
        properties,
        ...(identity.userId ? { userId: identity.userId } : {}),
        ...(anonymousId ? { anonymousId } : {}),
        messageId,
        timestamp: now().toISOString(),
        context: {
          ...(hasCampaign ? { campaign } : {}),
          ...(email ? { traits: { email } } : {}),
          library: { name: "great-many-demo-edge", version: "1" },
        },
      };

      // Never log properties (they carry the treatment) or who it's about: the messageId is enough.
      const fields = { event, messageId };
      let status = 0;
      try {
        const res = await doFetch(config.endpoint ?? ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Basic ${btoa(`${config.writeKey}:`)}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(config.timeoutMs ?? 5000),
        });
        status = res.status;
      } catch {
        // timeout or connection error: status stays 0
      }
      if (status >= 200 && status < 300) log.info("segment event delivered", { ...fields, status });
      else log.warn("segment event not delivered", { ...fields, status });
    },
  };
}
