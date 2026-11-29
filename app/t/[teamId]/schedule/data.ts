/** Loads one version of a team's schedule, plus everything the views around it need. */
import "server-only";
import { buildModel, versionInfo } from "@/components/schedule/model";
import type { ReviewStatusEntry, ScheduleModel, VersionInfo } from "@/components/schedule/types";
import { todayISO } from "@/lib/dates";
import { getStore } from "@/lib/data/store";
import { getTeamShell } from "@/lib/data/team";
import type { MemberSummary } from "@/lib/data/types";
import type { ScheduleRow, TeamRow } from "@/lib/types";
import { ensureDemoSchedules } from "@/lib/data/demo";

export interface ScheduleBundle {
  team: TeamRow;
  members: MemberSummary[];
  me: MemberSummary | null;
  demo: boolean;
  /** The version on screen. */
  schedule: ScheduleRow;
  /** The version before it (for "what changed"). */
  previous: ScheduleRow | null;
  /** Every version, newest first. */
  versions: VersionInfo[];
  isLatest: boolean;
  model: ScheduleModel;
  previousModel: ScheduleModel | null;
  /** Everyone's decision on the version on screen (people who haven't answered are absent). */
  reviews: ReviewStatusEntry[];
}

/** `version` is the `?v=` search param; anything unusable falls back to the newest version. */
export async function loadSchedule(
  teamId: string,
  version?: string | string[],
): Promise<ScheduleBundle | null> {
  const shell = await getTeamShell(teamId);
  if (!shell) return null;
  await ensureDemoSchedules(teamId);

  const store = getStore(teamId);
  const [all, availability, reviews] = await Promise.all([
    store.listSchedules(teamId),
    store.listAvailability(teamId),
    store.listReviews(teamId),
  ]);
  const newest = all[all.length - 1];
  if (!newest) return null;

  const wanted = Number(Array.isArray(version) ? version[0] : version);
  const schedule = all.find((s) => s.version === wanted) ?? newest;
  const previous = all.filter((s) => s.version < schedule.version).at(-1) ?? null;

  const today = todayISO();
  const build = (s: ScheduleRow) =>
    buildModel({
      team: shell.team,
      members: shell.members,
      meId: shell.me?.id ?? null,
      schedule: s,
      availability,
      today,
    });

  return {
    team: shell.team,
    members: shell.members,
    me: shell.me,
    demo: shell.demo,
    schedule,
    previous,
    versions: [...all].reverse().map(versionInfo),
    isLatest: schedule.version === newest.version,
    model: build(schedule),
    previousModel: previous ? build(previous) : null,
    reviews: reviews
      .filter((r) => r.schedule_id === schedule.id)
      .flatMap((r) => (r.member_id ? [{ memberId: r.member_id, decision: r.decision }] : [])),
  };
}
