// Deno entry for the availability snapshot refresh. pg_cron calls it; see handler.ts.

import { createClient } from "@supabase/supabase-js";
import { createBoulevard } from "../_shared/boulevard.ts";
import { createHandler } from "./handler.ts";
import { createSnapshotStore } from "./store.ts";

const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} must be set`);
  return value;
};

const secretKey = (JSON.parse(env("SUPABASE_SECRET_KEYS")) as Record<string, string>).default;
const admin = createClient(env("SUPABASE_URL"), secretKey, { auth: { persistSession: false } });

const boulevardConfig = {
  baseUrl: env("BOULEVARD_BASE_URL"),
  clientId: env("BOULEVARD_CLIENT_ID"),
  clientSecret: env("BOULEVARD_CLIENT_SECRET"),
  businessId: env("BOULEVARD_BUSINESS_ID"),
};

export default {
  fetch: createHandler({
    // The same secret as webhook-jobs: the cron job reads it from Vault (webhook_jobs_secret).
    cronSecret: env("WEBHOOK_JOBS_SECRET"),
    store: createSnapshotStore(admin),
    providers: {
      boulevard: (log) => createBoulevard(boulevardConfig, log),
    },
    defer: (work) => EdgeRuntime.waitUntil(work),
  }),
};
