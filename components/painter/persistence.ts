"use client";

/**
 * Where the painter's work goes.
 * - Real teams: Supabase `availability` (only non-Available days are stored) and
 *   `members.submitted_at`, both through the browser client (RLS: own rows only).
 * - /t/demo: memory only, kept per member for the life of the tab so moving between pages
 *   keeps your paint.
 * Chips (applied patterns) are session conveniences: localStorage, never the database.
 */
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Timestamp, UUID } from "@/lib/types";
import { safeStorage } from "./hooks";
import type { MarksWriter } from "./sync";
import type { AppliedPattern, Marks } from "./types";

export function supabaseWriter(memberId: UUID): MarksWriter {
  return {
    async write(diff) {
      const supabase = createSupabaseBrowserClient();
      if (diff.upserts.length) {
        const { error } = await supabase.from("availability").upsert(
          diff.upserts.map((u) => ({ member_id: memberId, date: u.date, state: u.state })),
          { onConflict: "member_id,date" },
        );
        if (error) throw error;
      }
      if (diff.deletes.length) {
        const { error } = await supabase
          .from("availability")
          .delete()
          .eq("member_id", memberId)
          .in("date", diff.deletes);
        if (error) throw error;
      }
    },
  };
}

export async function submitHomeworkRemote(memberId: UUID): Promise<Timestamp> {
  const at = new Date().toISOString();
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.from("members").update({ submitted_at: at }).eq("id", memberId);
  if (error) throw error;
  return at;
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
