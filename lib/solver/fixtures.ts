/**
 * Solver test and benchmark fixtures. Deterministic (seeded PRNG).
 */
import { dreamTeamRows } from "@/lib/fixtures/dream-team";
import { getPublicHolidays } from "@/lib/holidays";
import { defaultRuleInstances } from "@/lib/rules/registry";
import { buildSolveRequest } from "@/lib/solve-request";
import { addDays, datesOfYear, isoWeekday, monthOf } from "@/lib/dates";
import type {
  AvailabilityRow,
  MemberRow,
  RuleInstanceRow,
  RuleTemplateId,
  SolveRequest,
  TeamRow,
} from "@/lib/types";

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The seeded 3-person Dream Team (2027, US holidays, default rules). */
export function dreamTeamRequest(): SolveRequest {
  const { team, members, availability, rules } = dreamTeamRows();
  const holidays = getPublicHolidays(2027, "US").map((h) => ({ ...h, enabled: true }));
  return buildSolveRequest({ team, members, availability, rules, holidays });
}

const NAMES = [
  "Anna",
  "Ben",
  "Chloe",
  "Dev",
  "Ema",
  "Femi",
  "Gus",
  "Hana",
  "Ivo",
  "Jun",
  "Kai",
  "Lea",
  "Max",
  "Nia",
  "Oto",
];

export interface TeamOptions {
  size: number;
  year?: number;
  seed?: number;
  coverage?: { weekday: number; weekend: number; holiday: number };
  /** Override params/hard per template. */
  rules?: Partial<Record<RuleTemplateId, { params?: object; hard?: boolean; enabled?: boolean }>>;
  vacationsPerPerson?: number;
}

/** A synthetic team: two vacations each, weekday habits, at most one third away on any day. */
export function syntheticTeamRequest(opts: TeamOptions): SolveRequest {
  const year = opts.year ?? 2027;
  const rand = prng(opts.seed ?? 42);
  const coverage = opts.coverage ?? { weekday: 2, weekend: 1, holiday: 1 };
  const team: Pick<TeamRow, "year" | "coverage_weekday" | "coverage_weekend" | "coverage_holiday"> =
    {
      year,
      coverage_weekday: coverage.weekday,
      coverage_weekend: coverage.weekend,
      coverage_holiday: coverage.holiday,
    };
  const members: Pick<MemberRow, "id" | "name">[] = Array.from({ length: opts.size }, (_, i) => ({
    id: `m${String(i + 1).padStart(2, "0")}-0000-4000-8000-000000000000`,
    name: NAMES[i] ?? `Person ${i + 1}`,
  }));
  const dates = datesOfYear(year);
  const away = new Map<string, number>();
  const maxAway = Math.max(1, Math.floor(opts.size / 3));
  const availability: AvailabilityRow[] = [];
  for (const m of members) {
    const marks = new Map<string, "U" | "PW" | "PN">();
    for (let v = 0; v < (opts.vacationsPerPerson ?? 2); v++) {
      const start = Math.floor(rand() * (dates.length - 14));
      const len = 5 + Math.floor(rand() * 10);
      for (let k = 0; k < len; k++) {
        const d = addDays(dates[start]!, k);
        if (!d.startsWith(`${year}-`)) continue;
        if ((away.get(d) ?? 0) >= maxAway) continue;
        away.set(d, (away.get(d) ?? 0) + 1);
        marks.set(d, "U");
      }
    }
    const preferWd = 1 + Math.floor(rand() * 7);
    const avoidWd = 1 + ((preferWd + 2) % 7);
    const pnPerMonth = new Map<number, number>();
    for (const d of dates) {
      if (marks.has(d)) continue;
      const r = rand();
      const wd = isoWeekday(d);
      if (wd === avoidWd && r < 0.35) {
        const mo = monthOf(d);
        if ((pnPerMonth.get(mo) ?? 0) >= 6) continue;
        pnPerMonth.set(mo, (pnPerMonth.get(mo) ?? 0) + 1);
        marks.set(d, "PN");
      } else if (wd === preferWd && r < 0.25) marks.set(d, "PW");
    }
    for (const [date, state] of marks) availability.push({ member_id: m.id, date, state });
  }
  const rules: RuleInstanceRow[] = defaultRuleInstances().map((r) => {
    const o = opts.rules?.[r.template_id];
    return {
      ...r,
      params: { ...(r.params as object), ...(o?.params ?? {}) } as RuleInstanceRow["params"],
      hard: o?.hard ?? r.hard,
      enabled: o?.enabled ?? r.enabled,
      id: `rule-${r.template_id}`,
      team_id: "t",
    };
  });
  const holidays = getPublicHolidays(year, "US").map((h) => ({ ...h, enabled: true }));
  return buildSolveRequest({ team, members, availability, rules, holidays });
}
