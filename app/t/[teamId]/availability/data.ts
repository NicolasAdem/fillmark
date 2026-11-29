/**
 * Everything the year painter needs for one person, loaded on the server.
 * Demo mode (`/t/demo`) reads the Dream Team fixture and computes holidays locally; real
 * teams load through lib/data (Supabase or the in-memory local store).
 */
import "server-only";
import type { Holiday, Marks } from "@/components/painter/types";
import { getTeamShell, type MemberSummary } from "@/lib/data/team";
import { dreamTeamRows } from "@/lib/fixtures/dream-team";
import { getPublicHolidays } from "@/lib/holidays";
import { normalizeParams } from "@/lib/rules/registry";
import { getStore } from "@/lib/data/store";
import type { AvailabilityState, ISODate, TeamRow } from "@/lib/types";

export interface PainterData {
  team: TeamRow;
  me: MemberSummary | null;
  others: Array<{ id: string; name: string; submitted: boolean }>;
  marks: Marks;
  holidays: Holiday[];
  preferNotCap: number;
  /** Painting closes once the solver has run (team leaves "collecting"). */
  locked: boolean;
  demo: boolean;
}

/** Demo-only knobs for trying states without a database: ?as=ben&blank=1&locked=1&today=… */
export interface DemoOptions {
  as?: string;
  blank?: boolean;
  locked?: boolean;
}

function toMarks(rows: Array<{ date: ISODate; state: AvailabilityState }>): Marks {
  const out: Record<ISODate, AvailabilityState> = {};
  for (const r of rows) out[r.date] = r.state;
  return out;
}

export async function loadPainterData(
  teamId: string,
  demoOptions: DemoOptions = {},
): Promise<PainterData | null> {
  const shell = await getTeamShell(teamId);
  if (!shell) return null;
  const { team } = shell;

  if (shell.demo) {
    // The demo painter is a sandbox of the painting phase: everyone starts from the
    // fixture's homework state and it never locks (unless ?locked=1), although the demo
    // story itself has moved on to an approved v2. Paint stays in the tab.
    const rows = dreamTeamRows();
    const fixtureDone = new Map(rows.members.map((m) => [m.id, !!m.submitted_at]));
    const painted = await getStore(team.id).listAvailability(team.id);
    const me =
      shell.members.find((m) => m.name.toLowerCase() === demoOptions.as?.toLowerCase()) ??
      shell.members[0] ??
      null;
    const a3 = rows.rules.find((r) => r.template_id === "A3");
    return {
      team,
      me,
      others: shell.members
        .filter((m) => m.id !== me?.id)
        .map((m) => ({ id: m.id, name: m.name, submitted: fixtureDone.get(m.id) ?? false })),
      marks: demoOptions.blank || !me ? {} : toMarks(painted.filter((r) => r.member_id === me.id)),
      holidays: getPublicHolidays(team.year, team.country, team.region),
      preferNotCap: normalizeParams("A3", a3?.params).maxPerMonth,
      locked: !!demoOptions.locked,
      demo: true,
    };
  }

  const { me, members } = shell;
  const others = members
    .filter((m) => m.id !== me?.id)
    .map((m) => ({ id: m.id, name: m.name, submitted: !!m.submitted_at }));
  // Through the team data layer: Supabase (RLS) or the in-memory local store alike.
  const store = getStore(team.id);
  const [holidays, availability, rules] = await Promise.all([
    store.listHolidays(team.id),
    me ? store.listAvailability(team.id) : Promise.resolve([]),
    store.listRules(team.id),
  ]);
  const a3 = rules.find((r) => r.template_id === "A3");
  return {
    team,
    me,
    others,
    marks: toMarks(availability.filter((r) => r.member_id === me?.id)),
    holidays: holidays.filter((h) => h.enabled).map((h) => ({ date: h.date, name: h.name })),
    preferNotCap: normalizeParams("A3", a3?.params).maxPerMonth,
    locked: team.status !== "collecting",
    demo: false,
  };
}
