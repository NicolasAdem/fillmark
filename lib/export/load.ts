/**
 * Server-side loading for exports. Reads only through the data layer (`getStore`), and only
 * ever hands out APPROVED schedules.
 */
import "server-only";
import { serverEnv } from "@/lib/env";
import { ensureDemoSchedules } from "@/lib/data/demo";
import { getStore } from "@/lib/data/store";
import type { FeedBundle, MemberSummary } from "@/lib/data/types";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import { backendMode } from "@/lib/env";
import { hashToken } from "@/lib/tokens";
import type { TeamRow } from "@/lib/types";
import { toExportInput } from "./input";
import type { ExportInput } from "./types";

export type LoadedExport =
  | {
      ok: true;
      input: ExportInput;
      me: MemberSummary | null;
      /** The demo team. */ sample: boolean;
    }
  | { ok: false; reason: "not_found" | "not_approved" };

/** For the signed-in person: downloads and the print view. */
export async function loadExport(teamId: string): Promise<LoadedExport> {
  await ensureDemoSchedules(teamId);
  const store = getStore(teamId);
  const team = await store.getTeam(teamId);
  // Deleted teams export nothing until someone presses Undo (v1.3).
  if (!team || team.deleted_at) return { ok: false, reason: "not_found" };
  const [members, holidays, approved, me] = await Promise.all([
    store.listMembers(teamId),
    store.listHolidays(teamId),
    store.approvedSchedule(teamId),
    store.currentMember(teamId),
  ]);
  if (!approved) return { ok: false, reason: "not_approved" };
  return {
    ok: true,
    me,
    sample: teamId === DEMO_TEAM_ID,
    input: toExportInput({
      team,
      members,
      holidays,
      schedule: approved,
      origin: serverEnv.appUrl(),
    }),
  };
}

export type LoadedFeed =
  | {
      ok: true;
      input: ExportInput | null;
      memberId: string;
      team: Pick<TeamRow, "id" | "name" | "year">;
    }
  | { ok: false };

/**
 * For calendar apps: resolve a feed token with no session. Unknown and revoked tokens are
 * `{ ok: false }` (the route answers 404). A valid token before any approval gives
 * `input: null`: an empty calendar that fills in once the team approves.
 */
export async function loadFeed(token: string): Promise<LoadedFeed> {
  await ensureDemoSchedules(DEMO_TEAM_ID); // demo links read the demo's approved v2
  const hash = hashToken(token);
  const mode = backendMode();
  // Maintenance (production without Supabase): only demo links resolve.
  let bundle: FeedBundle | null =
    mode === "maintenance" ? null : await getStore().resolveFeed(hash);
  // Demo-team links live in the in-memory store even when Supabase is configured.
  if (!bundle && mode !== "local") bundle = await getStore(DEMO_TEAM_ID).resolveFeed(hash);
  if (!bundle) return { ok: false };

  const { schedule } = bundle;
  const team = { id: bundle.team.id, name: bundle.team.name, year: bundle.team.year };
  if (!schedule) return { ok: true, input: null, memberId: bundle.memberId, team };
  return {
    ok: true,
    memberId: bundle.memberId,
    team,
    input: toExportInput({
      team: bundle.team,
      members: bundle.members,
      holidays: bundle.holidays,
      schedule,
      origin: serverEnv.appUrl(),
    }),
  };
}
