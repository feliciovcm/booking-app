// Deno entry for the scheduled webhook jobs. pg_cron calls it; see handler.ts.

import { createClient } from "@supabase/supabase-js";
import { createAutomations } from "../_shared/automations.ts";
import { createSegment } from "../_shared/segment.ts";
import { parseBoulevardEvent } from "../_shared/boulevard-events.ts";
import { createBoulevard } from "../_shared/boulevard.ts";
import { applyAppointmentChange } from "../boulevard-webhook/process.ts";
import { createAppointmentBookings, createWebhookEvents } from "../boulevard-webhook/store.ts";
import { createHandler } from "./handler.ts";
import { createJobsStore } from "./store.ts";

const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} must be set`);
  return value;
};

const secretKey = (JSON.parse(env("SUPABASE_SECRET_KEYS")) as Record<string, string>).default;
const admin = createClient(env("SUPABASE_URL"), secretKey, { auth: { persistSession: false } });
const bookings = createAppointmentBookings(admin);

// Optional: Segment's server source (docs/tracking-plan.md). Unset: no server events.
const segment = createSegment({ writeKey: Deno.env.get("SEGMENT_WRITE_KEY") });
// Optional: where booking changes and alerts go (n8n, step 5b). Unset: nothing is sent.
const automations = createAutomations({ url: Deno.env.get("AUTOMATIONS_WEBHOOK_URL"), secret: Deno.env.get("AUTOMATIONS_SECRET") });

const boulevardConfig = {
  baseUrl: env("BOULEVARD_BASE_URL"),
  clientId: env("BOULEVARD_CLIENT_ID"),
  clientSecret: env("BOULEVARD_CLIENT_SECRET"),
  businessId: env("BOULEVARD_BUSINESS_ID"),
};

export default {
  fetch: createHandler({
    // The same value as the webhook_jobs_secret in Vault, which the cron job sends.
    cronSecret: env("WEBHOOK_JOBS_SECRET"),
    store: createJobsStore(admin),
    events: createWebhookEvents(admin),
    // Same processing as the receiver.
    process: async (event, log) => {
      await applyAppointmentChange(bookings, event.provider, parseBoulevardEvent(event.payload), log, {
        forward: automations.send,
        track: segment.track,
      });
    },
    providers: {
      boulevard: (log) => createBoulevard(boulevardConfig, log),
    },
    forward: automations.send,
    track: segment.track,
    defer: (work) => EdgeRuntime.waitUntil(work),
  }),
};
