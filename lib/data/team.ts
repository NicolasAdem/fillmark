/**
 * Loads what the team app shell needs. Server-only.
 *
 * Demo mode: `/t/demo` always renders the Dream Team fixture without a database, so every
 * page can be built and screenshotted before Supabase is wired up.
 */
import "server-only";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { DEMO_TEAM_ID, dreamTeamRows } from "@/lib/fixtures/dream-team";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { MemberRow, TeamRow } from "@/lib/types";

export type MemberSummary = Pick<
  MemberRow,
  "id" | "name" | "color" | "email" | "submitted_at" | "joined_at" | "user_id"
>;

export interface TeamShell {
  team: TeamRow;
  members: MemberSummary[];
  /** The signed-in person's member row (null in demo mode or when signed out). */
  me: MemberSummary | null;
  demo: boolean;
}

const MEMBER_COLUMNS = "id, name, color, email, submitted_at, joined_at, user_id" as const;

export const getTeamShell = cache(async (teamId: string): Promise<TeamShell | null> => {
  if (teamId === DEMO_TEAM_ID) {
    const { team, members } = dreamTeamRows();
    return { team, members, me: members[0] ?? null, demo: true };
  }
  if (!isSupabaseConfigured()) return null;
  if (!/^[0-9a-f-]{36}$/i.test(teamId)) return null;

  const supabase = await createSupabaseServerClient();
  const [{ data: user }, { data: team }, { data: members }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("teams").select("*").eq("id", teamId).maybeSingle(),
    supabase.from("members").select(MEMBER_COLUMNS).eq("team_id", teamId).order("joined_at"),
  ]);
  if (!team) return null; // RLS hides teams you're not on: same as not found.

  const list = (members ?? []) as MemberSummary[];
  const me = list.find((m) => m.user_id === user.user?.id) ?? null;
  return { team: team as TeamRow, members: list, me, demo: false };
});
