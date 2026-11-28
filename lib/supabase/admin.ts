import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicSupabaseEnv, serverEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Service-role client. BYPASSES RLS. Only for trusted server code that has no user session:
 * calendar feeds, cron-triggered reminders, the seed script. Never import from client code.
 */
export function createSupabaseAdminClient() {
  const env = publicSupabaseEnv();
  if (!env) throw new Error("Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL).");
  return createClient<Database>(env.url, serverEnv.supabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
