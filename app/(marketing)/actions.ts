"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  memoryWaitlist,
  normaliseEmail,
  RateLimiter,
  type WaitlistState,
} from "./_lib/waitlist-core";

const limiter = new RateLimiter(5, 60_000);

function serviceRoleConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

/**
 * "Pro for bigger teams" email capture. Stores in `public.waitlist` (service role, see
 * supabase/migrations/20261129000000_landing_waitlist.sql); falls back to memory when
 * Supabase isn't configured. Works without JavaScript (plain form post).
 */
export async function joinWaitlist(
  _prev: WaitlistState,
  formData: FormData,
): Promise<WaitlistState> {
  // Honeypot: real people never see this field. Pretend it worked.
  if (formData.get("company")) return { status: "success" };

  const email = normaliseEmail(formData.get("email"));
  if (!email) return { status: "invalid" };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "unknown";
  if (!limiter.allow(ip)) return { status: "tooMany" };

  if (!serviceRoleConfigured()) {
    memoryWaitlist.add(email);
    return { status: "success" };
  }

  try {
    // The `waitlist` table isn't in the generated Database type (foundation owns it), so use
    // the client untyped.
    const db = createSupabaseAdminClient() as unknown as SupabaseClient;
    const { error } = await db.from("waitlist").insert({ email, source: "landing" });
    // 23505 = already on the list. Same friendly answer; no hint whether an address is known.
    if (error && error.code !== "23505") throw error;
    return { status: "success" };
  } catch (error) {
    console.error("waitlist insert failed", error);
    return { status: "error" };
  }
}
