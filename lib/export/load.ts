/**
 * Server-side loading for exports. Reads only through the data layer (`getStore`), and only
 * ever hands out APPROVED schedules.
 */
import "server-only";
import { serverEnv } from "@/lib/env";
import { getStore } from "@/lib/data/store";
import type { FeedBundle, MemberSummary } from "@/lib/data/types";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import { isSupabaseConfigured } from "@/lib/env";
import { hashToken } from "@/lib/tokens";
import type { AvailabilityRow, HolidayRow, ScheduleRow, TeamRow } from "@/lib/types";
import { demoSchedule } from "./demo-schedule";
import { toExportInput } from "./input";
import type { ExportInput } from "./types";

export type LoadedExport =
  | { ok: true; input: ExportInput; me: MemberSummary | null; sample: boolean }
  | { ok: false; reason: "not_found" | "not_approved" };

/** Demo team only: stand in a sample schedule when nobody approved one. */
function withDemo(
  team: TeamRow,
  members: Array<{ id: string }>,
  availability: AvailabilityRow[],
  holidays: HolidayRow[],
  schedule: ScheduleRow | null,
): { schedule: ScheduleRow | null; sample: boolean } {
  if (schedule || team.id !== DEMO_TEAM_ID) return { schedule, sample: false };
  return { schedule: demoSchedule({ team, members, availability, holidays }), sample: true };
}

/** For the signed-in person: downloads and the print view. */
export async function loadExport(teamId: string): Promise<LoadedExport> {
  const store = getStore(teamId);
  const team = await store.getTeam(teamId);
  if (!team) return { ok: false, reason: "not_found" };
  const [members, holidays, approved, me] = await Promise.all([
    store.listMembers(teamId),
    store.listHolidays(teamId),
    store.approvedSchedule(teamId),
    store.currentMember(teamId),
  ]);
  const availability = teamId === DEMO_TEAM_ID ? await store.listAvailability(teamId) : [];
  const { schedule, sample } = withDemo(team, members, availability, holidays, approved);
  if (!schedule) return { ok: false, reason: "not_approved" };
  return {
    ok: true,
    me,
    sample,
    input: toExportInput({ team, members, holidays, schedule, origin: serverEnv.appUrl() }),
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
  const hash = hashToken(token);
  let bundle: FeedBundle | null = await getStore().resolveFeed(hash);
  // Demo-team links live in the in-memory store even when Supabase is configured.
  if (!bundle && isSupabaseConfigured()) bundle = await getStore(DEMO_TEAM_ID).resolveFeed(hash);
  if (!bundle) return { ok: false };

  let { schedule } = bundle;
  if (!schedule && bundle.team.id === DEMO_TEAM_ID) {
    const availability = await getStore(DEMO_TEAM_ID).listAvailability(DEMO_TEAM_ID);
    schedule = withDemo(bundle.team, bundle.members, availability, bundle.holidays, null).schedule;
  }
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
