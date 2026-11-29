"use client";

/**
 * Where the painter's work goes.
 * - Real teams: the team data layer (lib/data) via server actions, so Supabase and the
 *   in-memory local store behave the same. Only non-Available days are stored; "Homework
 *   done" sets members.submitted_at. Each save also nudges "last active" (debounced).
 * - /t/demo: memory only, kept per member for the life of the tab so moving between pages
 *   keeps your paint.
 * Chips (applied patterns) are session conveniences: localStorage, never the database.
 */
import {
  saveAvailabilityAction,
  submitHomeworkAction,
} from "@/app/t/[teamId]/availability/actions";
import type { Timestamp, UUID } from "@/lib/types";
import { safeStorage } from "./hooks";
import type { MarksWriter } from "./sync";
import type { AppliedPattern, Marks } from "./types";

export class PersistError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "PersistError";
  }
}

export function serverWriter(teamId: string, memberId: UUID): MarksWriter {
  return {
    async write(diff) {
      const res = await saveAvailabilityAction({ teamId, memberId, diff });
      if (!res.ok) {
        // Someone generated a schedule while you painted: reload into the locked view
        // instead of retrying a write the server will keep refusing.
        if (res.error === "team_locked") window.location.reload();
        throw new PersistError(res.error);
      }
    },
  };
}

export async function submitHomeworkRemote(teamId: string, memberId: UUID): Promise<Timestamp> {
  const res = await submitHomeworkAction({ teamId, memberId, done: true });
  if (!res.ok || !res.data.submittedAt) throw new PersistError(res.ok ? "unknown" : res.error);
  return res.data.submittedAt;
}

/* Demo: in-memory, per tab ---------------------------------------------------- */

interface DemoEntry {
  marks: Marks;
  patterns: readonly AppliedPattern[];
  submittedAt: Timestamp | null;
}
const demoMemory = new Map<string, DemoEntry>();

export const demoStore = {
  get: (memberId: UUID) => demoMemory.get(memberId) ?? null,
  set(memberId: UUID, patch: Partial<DemoEntry>) {
    const prev = demoMemory.get(memberId) ?? { marks: {}, patterns: [], submittedAt: null };
    demoMemory.set(memberId, { ...prev, ...patch });
  },
};

export const demoWriter: MarksWriter = {
  // A beat of latency so "Saving…" → "Saved" reads like the real thing.
  write: () => new Promise((resolve) => setTimeout(resolve, 180)),
};

/* Local conveniences ---------------------------------------------------------- */

const patternsKey = (memberId: UUID) => `fillmark.painter.patterns.${memberId}`;
const unsyncedKey = (memberId: UUID) => `fillmark.painter.unsynced.${memberId}`;
const UNSYNCED_MAX_AGE_MS = 14 * 86_400_000;

export const localDrafts = {
  loadPatterns(memberId: UUID): AppliedPattern[] {
    try {
      const raw = safeStorage.get(patternsKey(memberId));
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as AppliedPattern[]) : [];
    } catch {
      return [];
    }
  },
  savePatterns(memberId: UUID, patterns: readonly AppliedPattern[]) {
    safeStorage.set(patternsKey(memberId), patterns.length ? JSON.stringify(patterns) : null);
  },
  /** Edits that never reached the server (closed the tab while offline). */
  loadUnsynced(memberId: UUID): Marks | null {
    try {
      const raw = safeStorage.get(unsyncedKey(memberId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { at: number; marks: Marks };
      if (Date.now() - parsed.at > UNSYNCED_MAX_AGE_MS) return null;
      return parsed.marks;
    } catch {
      return null;
    }
  },
  saveUnsynced(memberId: UUID, marks: Marks | null) {
    safeStorage.set(
      unsyncedKey(memberId),
      marks ? JSON.stringify({ at: Date.now(), marks }) : null,
    );
  },
};
