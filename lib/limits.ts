/**
 * Abuse and cost limits. Server-only.
 *
 * With Supabase they live in the database (`public.rate_take`, migration
 * 20261130000000_launch.sql), so they hold across processes and restarts; keys are stored
 * as sha256 hashes. In local mode (dev, CI, e2e: nothing real is sent) they're skipped,
 * except where a caller asks for the in-memory fallback.
 *
 * Team creation per email and invites per team are ALSO enforced inside the database
 * (create_team / invite_member), so the RPCs can't be called around them.
 */
import "server-only";
import { backendMode } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface Limit {
  bucket: string;
  max: number;
  windowSeconds: number;
}

export const LIMIT = {
  /** Sign-in codes: 5 per address per hour, and one per 30 s. */
  loginEmail: { bucket: "login_email", max: 5, windowSeconds: 3600 },
  loginResend: { bucket: "login_resend", max: 1, windowSeconds: 30 },
  /** Sign-in codes from one IP address (stops someone mailing a list of strangers). */
  loginIp: { bucket: "login_ip", max: 30, windowSeconds: 3600 },
  /** New teams: 10 per IP per day (5 per email per day is enforced in create_team). */
  teamIp: { bucket: "team_ip", max: 10, windowSeconds: 86_400 },
  /** One solve per team per 10 s (the solver's in-memory in-flight guard stays too). */
  solveTeam: { bucket: "solve_team", max: 1, windowSeconds: 10 },
  /** Waitlist sign-ups: 5 per IP per minute. */
  waitlistIp: { bucket: "waitlist_ip", max: 5, windowSeconds: 60 },
} as const satisfies Record<string, Limit>;

/** Sliding window in memory: local mode, and the fallback when the database is unreachable. */
export class MemoryLimiter {
  private hits = new Map<string, number[]>();

  /** 0 when allowed (and counted), else seconds until the next slot. */
  take(limit: Limit, key: string, now = Date.now()): number {
    const id = `${limit.bucket}:${key.toLowerCase()}`;
    const windowMs = limit.windowSeconds * 1000;
    const recent = (this.hits.get(id) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit.max) {
      this.hits.set(id, recent);
      return Math.max(1, Math.ceil((recent[0]! + windowMs - now) / 1000));
    }
    recent.push(now);
    this.hits.set(id, recent);
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (v.every((t) => now - t >= windowMs)) this.hits.delete(k);
    }
    return 0;
  }
}

const g = globalThis as unknown as { __fillmarkLimiter?: MemoryLimiter };
const memory = (g.__fillmarkLimiter ??= new MemoryLimiter());

/**
 * Take one slot. Returns 0 when allowed, else seconds to wait. `memoryInLocalMode` keeps the
 * old in-process behaviour where local mode needs it (the waitlist).
 */
export async function takeLimit(
  limit: Limit,
  key: string,
  opts: { memoryInLocalMode?: boolean } = {},
): Promise<number> {
  // No client address (a host that doesn't forward it): don't lump every visitor into one
  // shared bucket. Per-email and per-team limits still apply.
  if (key === UNKNOWN_IP) return 0;
  const mode = backendMode();
  if (mode !== "supabase") return opts.memoryInLocalMode ? memory.take(limit, key) : 0;
  try {
    const { data, error } = await createSupabaseAdminClient().rpc("rate_take", {
      p_bucket: limit.bucket,
      p_key: key,
      p_max: limit.max,
      p_window_seconds: limit.windowSeconds,
    });
    if (error) throw error;
    return typeof data === "number" ? data : 0;
  } catch (err) {
    // The database is having a moment: keep limiting, per process.
    console.error("[limits] rate_take failed, using memory", err);
    return memory.take(limit, key);
  }
}

export const UNKNOWN_IP = "unknown";

/** The caller's IP address as the host's proxy reports it ("unknown" if it doesn't). */
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    headers.get("cf-connecting-ip")?.trim() ||
    UNKNOWN_IP
  );
}
