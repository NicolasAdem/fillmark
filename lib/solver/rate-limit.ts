/**
 * One solve per team per 10 s, in memory (one Node process on Hostinger; no workers, no
 * timers: stale entries are pruned on access).
 *
 * The solve contract carries no team id, so the key is, in order: the `x-fillmark-team`
 * header, the `team` query parameter, or a hash of the request's sorted member ids (member
 * ids are per-team UUIDs, so this identifies the team without a contract change).
 */
import "server-only";
import { createHash } from "node:crypto";
import type { SolveRequest } from "@/lib/types";

export const SOLVE_INTERVAL_MS = 10_000;

const lastStart = new Map<string, number>();
const inFlight = new Set<string>();

export function teamKey(req: SolveRequest, headerTeam?: string | null, queryTeam?: string | null) {
  const explicit = headerTeam?.trim() || queryTeam?.trim();
  if (explicit) return `team:${explicit.slice(0, 64)}`;
  const ids = req.members.map((m) => m.id).sort();
  return `members:${createHash("sha256").update(ids.join("\n")).digest("hex").slice(0, 32)}`;
}

/** Try to start a solve. Returns 0 when allowed, else milliseconds until the next slot. */
export function acquire(key: string, now = Date.now()): number {
  if (lastStart.size > 2_000) {
    for (const [k, t] of lastStart)
      if (now - t >= SOLVE_INTERVAL_MS && !inFlight.has(k)) lastStart.delete(k);
  }
  const last = lastStart.get(key);
  if (inFlight.has(key)) return Math.max(1_000, SOLVE_INTERVAL_MS - (now - (last ?? now)));
  if (last !== undefined && now - last < SOLVE_INTERVAL_MS) return SOLVE_INTERVAL_MS - (now - last);
  lastStart.set(key, now);
  inFlight.add(key);
  return 0;
}

export function release(key: string) {
  inFlight.delete(key);
}

/** Tests only. */
export function resetRateLimit() {
  lastStart.clear();
  inFlight.clear();
}
