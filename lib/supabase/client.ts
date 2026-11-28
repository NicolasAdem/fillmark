"use client";

import { createBrowserClient } from "@supabase/ssr";
import { publicSupabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

let client: ReturnType<typeof createBrowserClient<Database>> | null = null;

/** Browser Supabase client (anon key + the user's session cookie). RLS applies. */
export function createSupabaseBrowserClient() {
  const env = publicSupabaseEnv();
  if (!env) throw new Error("Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY).");
  client ??= createBrowserClient<Database>(env.url, env.anonKey);
  return client;
}
