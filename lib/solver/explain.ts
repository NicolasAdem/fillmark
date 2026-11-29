/**
 * Turn the elastic solve's minimal relaxed set into plain-English conflicts (Issue objects
 * with 1-3 one-click fixes), and the relaxed schedule's actual violations into brokenRules.
 * Pure: no HiGHS.
 */
import type { BrokenRule, ISODate, RuleParamsMap } from "@/lib/types";
import type { Grid, Violation } from "./check";
import { dateListValue, type Issue, type IssueFix, type SolverT, formatValues } from "./issues";
import type { Group, GroupKind } from "./model";
import {
  dropFixedDayFix,
  dropPairFix,
  hardRestParams,
  precheckPrepared,
  restFixes,
  shortDayIssues,
} from "./precheck-core";
import type { Prepared } from "./prepare";

const MAX_CONFLICTS = 8;

interface Cluster {
  kind: GroupKind;
  ruleId: string;
  p: number | null;
  q: number | null;
  groups: Group[];
  weight: number;
}

/** Group relaxed instances by (kind, rule, person): one conflict per cluster. */
function clusters(relaxed: Group[]): Cluster[] {
  const map = new Map<string, Cluster>();
  for (const g of relaxed) {
    const key =
      g.kind === "coverage" ? `coverage|${g.ruleId}` : `${g.kind}|${g.ruleId}|${g.p}|${g.q}`;
    const c = map.get(key) ?? {
      kind: g.kind,
      ruleId: g.ruleId,
      p: g.p,
      q: g.q,
      groups: [],
      weight: 0,
    };
    c.groups.push(g);
    c.weight += g.weight;
    map.set(key, c);
  }
  return [...map.values()].sort((a, b) => b.weight - a.weight || a.groups[0]!.id - b.groups[0]!.id);
}

function monthsOf(c: Cluster) {
  return new Set(c.groups.map((g) => g.month).filter((m): m is number => m !== null));
}

/** Days in the cluster's months where the relaxed schedule breaks that rule for that person. */
function brokenDays(c: Cluster, broken: Violation[]): number[] {
  const months = monthsOf(c);
  const days = new Set<number>();
  for (const v of broken) {
    if (v.kind !== c.kind || v.ruleId !== c.ruleId) continue;
    if (c.kind !== "coverage" && (v.p !== c.p || v.q !== c.q)) continue;
    if (v.month !== null && months.size && !months.has(v.month)) continue;
    for (const d of v.days) days.add(d);
  }
  return [...days].sort((a, b) => a - b);
}

function freeOn(prep: Prepared, d: number) {
  let n = 0;
  for (let p = 0; p < prep.P; p++) if (prep.cell[p]![d] !== "U") n++;
  return n;
}

function band(prep: Prepared, ruleId: string) {
  return prep.fairness.find((f) => f.rule.id === ruleId);
}

export function explainRelaxed(
  prep: Prepared,
  relaxed: Group[],
  grid: Grid,
  broken: Violation[],
): Issue[] {
  const name = (p: number) => prep.members[p]!.name;
  const id = (p: number) => prep.members[p]!.id;
  const out: Issue[] = [];
  // Precheck errors are proofs with the clearest wording: use them for the rules they cover.
  const pre = precheckPrepared(prep).filter((i) => i.severity === "error");
  const restProof = pre.filter((i) =>
    ["restTooTight", "restExact", "capacityYear", "capacityWindow"].includes(i.code),
  );
  const fixedProof = pre.filter((i) =>
    ["fixedApart", "fixedTooMany", "fixedInARow", "fixedOverBand"].includes(i.code),
  );

  const all = clusters(relaxed);
  // Fairness bands are the cheapest thing to bend and usually bend as a side effect of a
  // deeper clash; explain them only when nothing else is relaxed.
  const deeper = all.some((c) => c.kind !== "band");
  for (const c of all) {
    if (c.kind === "band" && deeper) continue;
    if ((c.kind === "S1" || c.kind === "S2") && restProof.length) {
      out.push(...restProof);
      continue;
    }
    if ((c.kind === "W4" || c.kind === "P1") && c.p !== null) {
      const mine = fixedProof.filter((i) => i.memberIds.includes(prep.members[c.p!]!.id));
      if (mine.length) {
        out.push(...mine);
        continue;
      }
    }
    const days = brokenDays(c, broken);
    const dates = days.map((d) => prep.dates[d]!);
    const p = c.p;

    switch (c.kind) {
      case "coverage":
      case "unavailable": {
        // Days that needed this (uncovered, or covered by someone who is away).
        const target =
          c.kind === "coverage"
            ? c.groups.map((g) => g.d!).filter((d) => d !== null)
            : days.length
              ? days
              : [];
        const short = target.filter((d) => freeOn(prep, d) < prep.required[d]!);
        if (short.length) {
          out.push(...shortDayIssues(prep, short));
        } else if (c.kind === "unavailable" && p !== null && dates.length) {
          out.push({
            code: "unavailableNeeded",
            severity: "error",
            ruleId: c.ruleId,
            dates,
            memberIds: [id(p)],
            values: { name: name(p), dateList: dateListValue(dates), count: dates.length },
            fixes: [
              {
                code: "markAvailableMany",
                values: { name: name(p), count: dates.length },
                patch: { kind: "availability", memberId: id(p), dates, state: "A" },
              },
              ...restFixes(prep).slice(0, 2),
            ],
          });
        } else {
          const cov = target.map((d) => prep.dates[d]!);
          const required = Math.max(0, Math.min(...target.map((d) => prep.required[d]!)) - 1);
          out.push({
            code: "rulesClash",
            severity: "error",
            ruleId: c.ruleId,
            dates: cov,
            memberIds: [],
            values: { dateList: dateListValue(cov) },
            fixes: [
              {
                code: "lowerCoverageMany",
                values: { required, count: cov.length },
                patch: { kind: "coverage", dates: cov, required },
              },
              ...restFixes(prep).slice(0, 2),
            ],
          });
        }
        break;
      }
      case "band": {
        const f = band(prep, c.ruleId);
        if (!f || p === null) break;
        const actual = f.dayIdx.reduce((n, d) => n + (grid[p]![d] ? 1 : 0), 0);
        const target = Math.round(f.targets.target[p]! * 10) / 10;
        const needed = Math.max(
          f.band + 1,
          Math.ceil(Math.abs(actual - f.targets.target[p]!) - 1e-9),
        );
        const fixes: IssueFix[] = [
          {
            code: "widenBand",
            values: { band: needed },
            patch: { kind: "rule", ruleId: f.rule.id, params: { band: needed } },
          },
          {
            code: "bandAsPreference",
            values: { label: f.template },
            patch: { kind: "rule", ruleId: f.rule.id, hard: false },
          },
        ];
        if (f.template === "F1" && !(f.rule.params as RuleParamsMap["F1"]).proportional)
          fixes.push({
            code: "proportionalTargets",
            values: {},
            patch: {
              kind: "rule",
              ruleId: f.rule.id,
              params: { band: f.band, proportional: true },
            },
          });
        out.push({
          code: "bandClash",
          severity: "error",
          ruleId: f.rule.id,
          dates: [],
          memberIds: [id(p)],
          values: { label: f.template, band: f.band, name: name(p), actual, target },
          fixes,
        });
        break;
      }
      case "S1": {
        if (p === null) break;
        const s1 = prep.s1.find((s) => s.rule.id === c.ruleId);
        if (!s1) break;
        // Longest streak in the relaxed schedule inside those days.
        let best = { start: days[0] ?? 0, len: 0 };
        let start = -1;
        let prevOrd = -2;
        let len = 0;
        for (const d of days) {
          if (prep.ord[d] === prevOrd + 1) len++;
          else {
            start = d;
            len = 1;
          }
          prevOrd = prep.ord[d]!;
          if (len > best.len) best = { start, len };
        }
        const streak = Math.max(best.len, s1.k + 1);
        out.push({
          code: "tooManyInARow",
          severity: "error",
          ruleId: c.ruleId,
          dates,
          memberIds: [id(p)],
          values: { name: name(p), days: streak, date: prep.dates[best.start]!, max: s1.k },
          fixes: [
            {
              code: "allowMoreInARow",
              values: { max: streak },
              patch: {
                kind: "rule",
                ruleId: c.ruleId,
                params: { maxInARow: Math.min(14, streak) },
              },
            },
            ...restFixes(prep)
              .filter((f) => f.code !== "allowMoreInARow")
              .slice(0, 1),
          ],
        });
        break;
      }
      case "S2": {
        if (p === null) break;
        const s2 = prep.s2.find((s) => s.rule.id === c.ruleId);
        if (!s2) break;
        const exact = restExactValues(prep);
        out.push(
          exact
            ? {
                code: "restExact",
                severity: "error",
                ruleId: c.ruleId,
                dates,
                memberIds: prep.members.map((m) => m.id),
                values: exact,
                fixes: restFixes(prep),
              }
            : {
                code: "restClash",
                severity: "error",
                ruleId: c.ruleId,
                dates,
                memberIds: [id(p)],
                values: { name: name(p), rest: s2.rest, dateList: dateListValue(dates) },
                fixes: restFixes(prep),
              },
        );
        break;
      }
      case "S5": {
        if (p === null) break;
        out.push({
          code: "backToBackWeekends",
          severity: "error",
          ruleId: c.ruleId,
          dates,
          memberIds: [id(p)],
          values: { name: name(p), dateList: dateListValue(dates) },
          fixes: [
            {
              code: "backToBackAsPreference",
              values: {},
              patch: { kind: "rule", ruleId: c.ruleId, hard: false },
            },
          ],
        });
        break;
      }
      case "W4": {
        const f = prep.w4.find((x) => x.rule.id === c.ruleId && x.p === p && x.index === c.q);
        if (!f) break;
        out.push({
          code: "fixedClash",
          severity: "error",
          ruleId: c.ruleId,
          dates,
          memberIds: [id(f.p)],
          values: { name: name(f.p), weekday: f.weekday, dateList: dateListValue(dates) },
          fixes: [dropFixedDayFix(prep, f), ...restFixes(prep).slice(0, 1)],
        });
        break;
      }
      case "P1": {
        const pair = prep.p1.find((x) => x.rule.id === c.ruleId && x.a === c.p && x.b === c.q);
        if (!pair) break;
        out.push({
          code: "pairApart",
          severity: "error",
          ruleId: c.ruleId,
          dates,
          memberIds: [id(pair.a), id(pair.b)],
          values: { names: `${name(pair.a)}|${name(pair.b)}`, dateList: dateListValue(dates) },
          fixes: [dropPairFix(prep, pair)],
        });
        break;
      }
    }
  }

  // Merge duplicates: several clusters can point at the same short days or rest pattern.
  const merged = new Map<string, Issue>();
  for (const i of out) {
    const key = ["restExact", "restTooTight", "capacityYear"].includes(i.code)
      ? `${i.code}|${i.ruleId}`
      : `${i.code}|${i.ruleId}|${i.dates.join(",")}|${i.memberIds.join(",")}`;
    const prev = merged.get(key);
    if (prev) prev.dates = [...new Set([...prev.dates, ...i.dates])].sort();
    else merged.set(key, i);
  }
  return [...merged.values()].slice(0, MAX_CONFLICTS);
}

function restExactValues(prep: Prepared) {
  const { rest, maxInARow } = hardRestParams(prep);
  const eff = Math.max(rest, maxInARow === 1 ? 1 : 0);
  const open = prep.days.map((_, d) => d).filter((d) => !prep.locked[d] && prep.required[d]! > 0);
  const reqs = open.map((d) => prep.required[d]!);
  if (!reqs.length || !reqs.every((r) => r === reqs[0])) return null;
  if (prep.P !== reqs[0]! * (eff + 1)) return null;
  const unavailable = open.reduce(
    (n, d) => n + prep.members.filter((_, p) => prep.cell[p]![d] === "U").length,
    0,
  );
  return { people: prep.P, required: reqs[0]!, rest: eff, cycle: eff + 1, unavailable };
}

/* ---------------------------------------------------------------------------------------- */

/** brokenRules for a relaxed schedule: one entry per (rule, kind, person). */
export function brokenRules(
  prep: Prepared,
  broken: Violation[],
  grid: Grid,
  t: SolverT,
): BrokenRule[] {
  const merged = new Map<string, { v: Violation; days: Set<number> }>();
  for (const v of broken) {
    const key = `${v.kind}|${v.ruleId}|${v.p}|${v.q}`;
    const m = merged.get(key) ?? { v, days: new Set<number>() };
    for (const d of v.days) m.days.add(d);
    merged.set(key, m);
  }
  const name = (p: number | null) => (p === null ? "" : prep.members[p]!.name);
  const out: BrokenRule[] = [];
  for (const { v, days } of merged.values()) {
    const dates: ISODate[] = [...days].sort((a, b) => a - b).map((d) => prep.dates[d]!);
    const dateList = dateListValue(dates);
    let values: Record<string, string | number> = {
      name: name(v.p),
      dateList,
      count: dates.length,
    };
    switch (v.kind) {
      case "S1":
        values.max = prep.s1.find((s) => s.rule.id === v.ruleId)?.k ?? 1;
        break;
      case "S2":
        values.rest = prep.s2.find((s) => s.rule.id === v.ruleId)?.rest ?? 1;
        break;
      case "W4":
        values.weekday =
          prep.w4.find((f) => f.rule.id === v.ruleId && f.p === v.p && f.index === v.q)?.weekday ??
          1;
        break;
      case "P1":
        values = { names: `${name(v.p)}|${name(v.q)}`, dateList, count: dates.length };
        break;
      case "band": {
        const f = band(prep, v.ruleId)!;
        const p = v.p!;
        values = {
          label: t(`fairness.${f.template}`),
          name: name(p),
          actual: f.dayIdx.reduce((n, d) => n + (grid[p]![d] ? 1 : 0), 0),
          lo: f.targets.lo[p]!,
          hi: f.targets.hi[p]!,
        };
        break;
      }
    }
    out.push({ ruleId: v.ruleId, dates, message: t(`broken.${v.kind}`, formatValues(values, t)) });
  }
  return out;
}
