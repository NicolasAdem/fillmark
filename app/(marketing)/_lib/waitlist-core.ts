/** Pure helpers for the "Pro is coming" email capture. No I/O, so they are easy to test. */

export type WaitlistStatus = "idle" | "success" | "invalid" | "error" | "tooMany";
export interface WaitlistState {
  status: WaitlistStatus;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Trimmed, lower-cased address, or null when it isn't one. */
export function normaliseEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

/** Sliding-window limiter, per key, in memory. Good enough for one Node process. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    // Keep the map from growing forever.
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits)
        if (v.every((t) => now - t >= this.windowMs)) this.hits.delete(k);
    }
    return true;
  }
}

/** Used when Supabase isn't configured (local dev, demo deployments). Lost on restart. */
export const memoryWaitlist = new Set<string>();
