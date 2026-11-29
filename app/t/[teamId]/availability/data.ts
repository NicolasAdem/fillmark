/**
 * Everything the year painter needs for one person, loaded on the server.
 * Demo mode (`/t/demo`) reads the Dream Team fixture and computes holidays locally.
 */
import "server-only";
import type { Holiday, Marks } from "@/components/painter/types";
import { getTeamShell, type MemberSummary } from "@/lib/data/team";
import { dreamTeamRows } from "@/lib/fixtures/dream-team";
import { getPublicHolidays } from "@/lib/holidays";
import { defaultParams, normalizeParams } from "@/lib/rules/registry";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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
    const rows = dreamTeamRows();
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
        .map((m) => ({ id: m.id, name: m.name, submitted: !!m.submitted_at })),
      marks:
        demoOptions.blank || !me
          ? {}
          : toMarks(rows.availability.filter((r) => r.member_id === me.id)),
      holidays: getPublicHolidays(team.year, team.country, team.region),
      preferNotCap: normalizeParams("A3", a3?.params).maxPerMonth,
      locked: !!demoOptions.locked || team.status !== "collecting",
      demo: true,
    };
  }

  const { me, members } = shell;
  const others = members
    .filter((m) => m.id !== me?.id)
    .map((m) => ({ id: m.id, name: m.name, submitted: !!m.submitted_at }));
  const supabase = await createSupabaseServerClient();
  const [holidaysRes, marksRes, a3Res] = await Promise.all([
    supabase
      .from("holidays")
      .select("date, name")
      .eq("team_id", team.id)
      .eq("enabled", true)
      .order("date"),
    me
      ? supabase.from("availability").select("date, state").eq("member_id", me.id)
      : Promise.resolve({ data: [] as Array<{ date: string; state: AvailabilityState }> }),
    supabase
      .from("rule_instances")
      .select("params")
      .eq("team_id", team.id)
      .eq("template_id", "A3")
      .maybeSingle(),
  ]);
  return {
    team,
    me,
    others,
    marks: toMarks(marksRes.data ?? []),
    holidays: (holidaysRes.data ?? []).map((h) => ({ date: h.date, name: h.name })),
    preferNotCap: a3Res.data
      ? normalizeParams("A3", a3Res.data.params).maxPerMonth
      : defaultParams("A3").maxPerMonth,
    locked: team.status !== "collecting",
    demo: false,
  };
}
