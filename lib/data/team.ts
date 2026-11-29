/**
 * Loads what the team app shell needs. Server-only.
 *
 * Demo mode: `/t/demo` always renders the Dream Team fixture, held by the in-memory local
 * store, so every page can be built and screenshotted without a database. Its two schedule
 * versions and reviews are built on first use (`ensureDemoSchedules`, lib/data/demo.ts). Real teams come
 * from Supabase (or, with no Supabase configured, from the same local store).
 */
import "server-only";
import { cache } from "react";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import type { TeamRow } from "@/lib/types";
import { ensureDemoSchedules } from "./demo";
import { getStore } from "./store";
import type { MemberSummary } from "./types";

export type { MemberSummary } from "./types";

export interface TeamShell {
  team: TeamRow;
  members: MemberSummary[];
  /** The signed-in person's member row (the sample's first person in demo mode). */
  me: MemberSummary | null;
  demo: boolean;
  /** True when running without Supabase (data lives in memory, sign-in is simulated). */
  local: boolean;
}

export const getTeamShell = cache(async (teamId: string): Promise<TeamShell | null> => {
  const demo = teamId === DEMO_TEAM_ID;
  if (!demo && !/^[0-9a-f-]{36}$/i.test(teamId)) return null;

  if (demo) await ensureDemoSchedules(teamId); // every demo page tells the same story
  const store = getStore(teamId);
  const team = await store.getTeam(teamId); // RLS hides teams you're not on: same as not found.
  if (!team) return null;
  const [members, me] = await Promise.all([store.listMembers(teamId), store.currentMember(teamId)]);
  return { team, members, me, demo, local: store.kind === "local" };
});
