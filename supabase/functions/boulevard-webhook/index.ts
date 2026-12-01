// Deno entry for the Boulevard webhook receiver. Wires the handler to Postgres and to
// EdgeRuntime.waitUntil, which keeps processing running after the 200 goes back.

import { createClient } from "@supabase/supabase-js";
import { createAutomations } from "../_shared/automations.ts";
import { createSegment } from "../_shared/segment.ts";
import { parseBoulevardEvent } from "../_shared/boulevard-events.ts";
import { createHandler } from "./handler.ts";
import { applyAppointmentChange } from "./process.ts";
import { createAppointmentBookings, createWebhookEvents } from "./store.ts";

const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} must be set`);
  return value;
};

// Secret key = service_role: webhook_events and the mapping tables are server only, and
// clients can't write bookings. Every value written comes from a verified, parsed event.
const secretKey = (JSON.parse(env("SUPABASE_SECRET_KEYS")) as Record<string, string>).default;
const admin = createClient(env("SUPABASE_URL"), secretKey, { auth: { persistSession: false } });
const bookings = createAppointmentBookings(admin);

// Optional: Segment's server source (docs/tracking-plan.md). Unset: no server events.
const segment = createSegment({ writeKey: Deno.env.get("SEGMENT_WRITE_KEY") });
// Optional: where booking changes and alerts go (n8n, step 5b). Unset: nothing is sent.
const automations = createAutomations({ url: Deno.env.get("AUTOMATIONS_WEBHOOK_URL"), secret: Deno.env.get("AUTOMATIONS_SECRET") });

export default {
  fetch: createHandler({
    secretBase64: env("BOULEVARD_CLIENT_SECRET"),
    events: createWebhookEvents(admin),
    // Boulevard's payload -> our AppointmentChange -> bookings. Throwing leaves the event unprocessed.
    process: async (event, log) => {
      await applyAppointmentChange(bookings, event.provider, parseBoulevardEvent(event.payload), log, {
        forward: automations.send,
        track: segment.track,
      });
    },
    defer: (work) => EdgeRuntime.waitUntil(work),
  }),
};
