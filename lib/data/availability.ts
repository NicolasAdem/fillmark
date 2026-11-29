/**
 * Writing one person's painted year, and the "last active" trail it leaves.
 *
 * Painting is many tiny autosaves, so the activity log gets at most one
 * `availability.updated` row per person per AVAILABILITY_ACTIVITY_EVERY_MS: enough for the
 * homework tracker's "last active", quiet enough for the feed.
 */
import "server-only";
import { AVAILABILITY_STATES, type ISODate } from "@/lib/types";
import { DbError } from "./result";
import type { Store } from "./store";
import type { AvailabilityDiff } from "./types";

export const AVAILABILITY_ACTIVITY_EVERY_MS = 5 * 60_000;
/** A full year twice over: anything bigger is not a painter diff. */
const MAX_DIFF_DAYS = 800;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Check a diff from the browser: real dates in the team's year, known states, sane size. */
export function parseAvailabilityDiff(input: unknown, year: number): AvailabilityDiff {
  const bad = () => new DbError("invalid_input", "availability diff");
  if (!input || typeof input !== "object") throw bad();
  const { upserts, deletes } = input as { upserts?: unknown; deletes?: unknown };
  if (!Array.isArray(upserts) || !Array.isArray(deletes)) throw bad();
  if (upserts.length + deletes.length > MAX_DIFF_DAYS) throw bad();
  const inYear = (d: unknown): d is ISODate =>
    typeof d === "string" &&
    ISO.test(d) &&
    d.startsWith(`${year}-`) &&
    !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
  const states = new Set<string>(AVAILABILITY_STATES);
  const out: AvailabilityDiff = { upserts: [], deletes: [] };
  const seen = new Set<string>();
  for (const u of upserts) {
    const { date, state } = (u ?? {}) as { date?: unknown; state?: unknown };
    if (!inYear(date) || typeof state !== "string" || !states.has(state) || seen.has(date)) {
      throw bad();
    }
    seen.add(date);
    out.upserts.push({ date, state: state as AvailabilityDiff["upserts"][number]["state"] });
  }
  for (const d of deletes) {
    if (!inYear(d) || seen.has(d)) throw bad();
    seen.add(d);
    out.deletes.push(d);
  }
  return out;
}

/** Log `availability.updated` unless this person already has one in the last 5 minutes. */
export async function noteAvailabilityUpdate(
  store: Store,
  teamId: string,
  memberId: string,
  count: number,
  now = Date.now(),
): Promise<boolean> {
  const last = await store.lastActivity(teamId, "availability.updated", memberId);
  if (last && now - Date.parse(last.created_at) < AVAILABILITY_ACTIVITY_EVERY_MS) return false;
  await store.logActivity(teamId, "availability.updated", { member_id: memberId, days: count });
  return true;
}
