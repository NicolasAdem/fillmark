/**
 * Normalise a validated SolveRequest into dense, index-based arrays the model builder,
 * the greedy start and the explainer share. Pure and deterministic: people and rules are
 * sorted by id, so the same request always builds the same model.
 */
import { diffDays, monthOf, weekendKey } from "@/lib/dates";
import type {
  ISODate,
  RuleParamsMap,
  RuleTemplateId,
  SolveDay,
  SolveMember,
  SolveRequest,
  SolveRule,
  SolveWeights,
} from "@/lib/types";
import {
  classTargets,
  isFairnessTemplate,
  type ClassTargets,
  type FairnessTemplate,
} from "./targets";

/** Default weights (mirror lib/solve-request.ts DEFAULT_WEIGHTS); request weights scale them. */
export const BASE_WEIGHTS: SolveWeights = { fairness: 10, preferences: 5, stability: 3 };

/** Cell state after normalisation: A available, U unavailable, PW prefer, PN prefer not. */
export type Cell = "A" | "U" | "PW" | "PN";

export interface FairnessSpec {
  rule: SolveRule;
  template: FairnessTemplate;
  band: number;
  hard: boolean;
  targets: ClassTargets;
  /** Day indices in the class. */
  dayIdx: number[];
}

export interface Prepared {
  req: SolveRequest;
  members: SolveMember[];
  rules: SolveRule[];
  days: SolveDay[];
  P: number;
  D: number;
  dates: ISODate[];
  /** Calendar ordinal of each day (days since the first day); handles gaps. */
  ord: number[];
  /** ordinal -> day index, or -1 when that calendar day is not in the request. */
  byOrd: Int32Array;
  required: number[];
  month: number[];
  /** Saturday of the weekend a day belongs to, or null on weekdays. */
  weekend: (ISODate | null)[];
  /** cell[p][d] */
  cell: Cell[][];
  /** Days up to and including lockedUntil are fixed to `previous`. */
  locked: boolean[];
  /** lockedOn[p][d]: person p works locked day d. */
  lockedOn: boolean[][];
  /** prevOn[p][d]: person p worked day d in `previous`. */
  prevOn: boolean[][] | null;
  /** First day index after the lock (where "the next 28 days" start). */
  firstOpen: number;
  memberIndex: Map<string, number>;
  // Rules, by template (hard/soft resolved).
  fairness: FairnessSpec[];
  s1: Array<{ rule: SolveRule; k: number; hard: boolean }>;
  s2: Array<{ rule: SolveRule; rest: number; hard: boolean }>;
  s5: Array<{ rule: SolveRule; hard: boolean }>;
  w4: Array<{ rule: SolveRule; p: number; weekday: number; index: number }>;
  p1: Array<{ rule: SolveRule; a: number; b: number; index: number }>;
  coverageRuleId: string;
  prefWeightPW: number;
  prefWeightPN: number;
  a2RuleId: string | null;
  a3RuleId: string | null;
  stability: { ruleId: string } | null;
  /** Objective multipliers from request.weights relative to the defaults. */
  mult: { fairness: number; preferences: number; stability: number };
  /** Unique weekend keys in order, with their day indices. */
  weekends: Array<{ key: ISODate; dayIdx: number[] }>;
}

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function params<T extends RuleTemplateId>(rule: SolveRule, _t: T): RuleParamsMap[T] {
  return rule.params as RuleParamsMap[T];
}

export function prepare(req: SolveRequest): Prepared {
  const members = [...req.members].sort(byId);
  const rules = [...req.rules].sort(byId);
  const days = req.days;
  const P = members.length;
  const D = days.length;
  const dates = days.map((d) => d.date);
  const first = dates[0] ?? `${req.year}-01-01`;
  const ord = dates.map((d) => diffDays(first, d));
  const span = (ord[D - 1] ?? 0) + 1;
  const byOrd = new Int32Array(span).fill(-1);
  ord.forEach((o, i) => (byOrd[o] = i));
  const memberIndex = new Map(members.map((m, i) => [m.id, i]));

  const a3 = rules.find((r) => r.templateId === "A3");
  const a2 = rules.find((r) => r.templateId === "A2");
  const pnCap = a3 ? params(a3, "A3").maxPerMonth : Infinity;

  // Cells. PN beyond A3.maxPerMonth (in date order) is treated as Available.
  const cell: Cell[][] = members.map((m) => {
    const marks = req.availability[m.id] ?? {};
    const pnUsed = new Map<number, number>();
    return days.map((day) => {
      const s = marks[day.date];
      if (s === "PN") {
        const mo = monthOf(day.date);
        const used = pnUsed.get(mo) ?? 0;
        if (used >= pnCap) return "A";
        pnUsed.set(mo, used + 1);
      }
      return s ?? "A";
    });
  });

  const lockedUntil = req.lockedUntil && req.previous ? req.lockedUntil : null;
  const locked = dates.map((d) => lockedUntil !== null && d <= lockedUntil);
  const prev = req.previous;
  const lockedOn = members.map((m) =>
    dates.map((d, i) => locked[i]! && (prev?.[d] ?? []).includes(m.id)),
  );
  const prevOn = prev ? members.map((m) => dates.map((d) => (prev[d] ?? []).includes(m.id))) : null;
  let firstOpen = locked.findIndex((l) => !l);
  if (firstOpen < 0) firstOpen = D;

  const required = days.map((d, i) =>
    locked[i] ? lockedOn.reduce((n, row) => n + (row[i] ? 1 : 0), 0) : d.required,
  );

  const fairness: FairnessSpec[] = [];
  for (const rule of rules) {
    if (!isFairnessTemplate(rule.templateId)) continue;
    const template = rule.templateId;
    const band = (rule.params as { band: number }).band;
    const proportional = template === "F1" ? params(rule, "F1").proportional : false;
    const targets = classTargets(
      { days, members, availability: req.availability },
      template,
      band,
      proportional,
      (i) => required[i]!,
    );
    const dayIdx: number[] = [];
    days.forEach((d, i) => {
      if (template === "F1" || (template === "F2" ? d.isWeekend : d.holidayName !== undefined))
        dayIdx.push(i);
    });
    fairness.push({ rule, template, band, hard: rule.hard, targets, dayIdx });
  }

  const s1 = rules
    .filter((r) => r.templateId === "S1")
    .map((rule) => ({ rule, k: params(rule, "S1").maxInARow, hard: rule.hard }));
  const s2 = rules
    .filter((r) => r.templateId === "S2")
    .map((rule) => ({ rule, rest: params(rule, "S2").restDays, hard: rule.hard }))
    .filter((s) => s.rest > 0);
  const s5 = rules.filter((r) => r.templateId === "S5").map((rule) => ({ rule, hard: rule.hard }));

  const w4: Prepared["w4"] = [];
  for (const rule of rules.filter((r) => r.templateId === "W4")) {
    params(rule, "W4").fixedDays.forEach((f, index) => {
      const p = memberIndex.get(f.memberId);
      if (p !== undefined) w4.push({ rule, p, weekday: f.weekday, index });
    });
  }
  const p1: Prepared["p1"] = [];
  for (const rule of rules.filter((r) => r.templateId === "P1")) {
    params(rule, "P1").pairs.forEach(([x, y], index) => {
      const a = memberIndex.get(x);
      const b = memberIndex.get(y);
      if (a !== undefined && b !== undefined && a !== b)
        p1.push({ rule, a: Math.min(a, b), b: Math.max(a, b), index });
    });
  }

  const st1 = rules.find((r) => r.templateId === "ST1");
  const w = req.weights ?? BASE_WEIGHTS;
  const weekendMap = new Map<ISODate, number[]>();
  dates.forEach((d, i) => {
    if (!days[i]!.isWeekend) return;
    const key = weekendKey(d) ?? d;
    const list = weekendMap.get(key) ?? [];
    list.push(i);
    weekendMap.set(key, list);
  });

  return {
    req,
    members,
    rules,
    days,
    P,
    D,
    dates,
    ord,
    byOrd,
    required,
    month: dates.map(monthOf),
    weekend: dates.map((d, i) => (days[i]!.isWeekend ? (weekendKey(d) ?? d) : null)),
    cell,
    locked,
    lockedOn,
    prevOn,
    firstOpen,
    memberIndex,
    fairness,
    s1,
    s2,
    s5,
    w4,
    p1,
    coverageRuleId: rules.find((r) => r.templateId === "C1")?.id ?? "C1",
    prefWeightPW: a2 ? params(a2, "A2").weight : 2,
    prefWeightPN: a3 ? params(a3, "A3").weight : 3,
    a2RuleId: a2?.id ?? null,
    a3RuleId: a3?.id ?? null,
    stability: st1 && prevOn ? { ruleId: st1.id } : null,
    mult: {
      fairness: w.fairness / BASE_WEIGHTS.fairness,
      preferences: w.preferences / BASE_WEIGHTS.preferences,
      stability: w.stability / BASE_WEIGHTS.stability,
    },
    weekends: [...weekendMap.entries()].map(([key, dayIdx]) => ({ key, dayIdx })),
  };
}

/** Day indices of the calendar window [ord(d), ord(d) + len - 1] that exist in the request. */
export function windowDays(prep: Prepared, start: number, len: number): number[] {
  const out: number[] = [];
  const o = prep.ord[start]!;
  for (let k = 0; k < len; k++) {
    const i = prep.byOrd[o + k];
    if (i !== undefined && i >= 0) out.push(i);
  }
  return out;
}

/** Can person p work day d at all (ignoring rules)? Locked days are decided by `previous`. */
export function canWork(prep: Prepared, p: number, d: number): boolean {
  if (prep.locked[d]) return prep.lockedOn[p]![d]!;
  return prep.cell[p]![d] !== "U" && prep.required[d]! > 0;
}

/** W4 applies on this day (person available, someone needed, not locked)? */
export function w4Applies(prep: Prepared, f: Prepared["w4"][number], d: number): boolean {
  return (
    !prep.locked[d] &&
    prep.required[d]! > 0 &&
    prep.cell[f.p]![d] !== "U" &&
    isoWeekdayOfOrd(prep, d) === f.weekday
  );
}

function isoWeekdayOfOrd(prep: Prepared, d: number): number {
  const [y, m, dd] = prep.dates[d]!.split("-").map(Number) as [number, number, number];
  const js = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
  return js === 0 ? 7 : js;
}
