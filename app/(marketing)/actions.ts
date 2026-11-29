"use server";

import { headers } from "next/headers";
import { backendMode } from "@/lib/env";
import { clientIp, LIMIT, takeLimit } from "@/lib/limits";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { memoryWaitlist, normaliseEmail, type WaitlistState } from "./_lib/waitlist-core";

/**
 * "Pro for bigger teams" email capture. Stores in `public.waitlist` (service role, see
 * supabase/migrations/20261129120000_landing_waitlist.sql); falls back to memory when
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

  // 5 per IP per minute, persisted in Supabase (v1.3); in memory in local mode.
  const ip = clientIp(await headers());
  if (await takeLimit(LIMIT.waitlistIp, ip, { memoryInLocalMode: true })) {
    return { status: "tooMany" };
  }

  const mode = backendMode();
  if (mode === "maintenance") return { status: "error" };
  if (mode === "local") {
    memoryWaitlist.add(email);
    return { status: "success" };
  }

  try {
    const { error } = await createSupabaseAdminClient()
      .from("waitlist")
      .insert({ email, source: "landing" });
    // 23505 = already on the list. Same friendly answer; no hint whether an address is known.
    if (error && error.code !== "23505") throw error;
    return { status: "success" };
  } catch (error) {
    console.error("waitlist insert failed", error);
    return { status: "error" };
  }
}
