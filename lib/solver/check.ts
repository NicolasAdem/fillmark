/**
 * Evaluate a schedule against the hard rules, independently of the MILP. Used to validate
 * warm starts, to list brokenRules for a relaxed schedule, and by the tests.
 */
import { addDays } from "@/lib/dates";
import type { GroupKind } from "./model";
import { w4Applies, windowDays, type Prepared } from "./prepare";

export interface Violation {
  kind: GroupKind;
  ruleId: string;
  p: number | null;
  q: number | null;
  month: number | null;
  /** Day indices involved. */
  days: number[];
}

/** on[p][d] */
export type Grid = boolean[][];

export function violations(prep: Prepared, on: Grid): Violation[] {
  const { P, D } = prep;
  const out: Violation[] = [];
  const push = (v: Violation) => {
    const prev = out.find(
      (o) =>
        o.kind === v.kind &&
        o.ruleId === v.ruleId &&
        o.p === v.p &&
        o.q === v.q &&
        o.month === v.month,
    );
    if (prev) {
      for (const d of v.days) if (!prev.days.includes(d)) prev.days.push(d);
      prev.days.sort((a, b) => a - b);
    } else out.push({ ...v, days: [...v.days].sort((a, b) => a - b) });
  };

  for (let d = 0; d < D; d++) {
    if (prep.locked[d]) continue;
    let n = 0;
    for (let p = 0; p < P; p++) if (on[p]![d]) n++;
    if (n !== prep.required[d]!)
      push({
        kind: "coverage",
        ruleId: prep.coverageRuleId,
        p: null,
        q: null,
        month: prep.month[d]!,
        days: [d],
      });
    for (let p = 0; p < P; p++) {
      if (on[p]![d] && prep.cell[p]![d] === "U")
        push({
          kind: "unavailable",
          ruleId: prep.coverageRuleId,
          p,
          q: null,
          month: prep.month[d]!,
          days: [d],
        });
    }
  }

  for (const f of prep.w4) {
    for (let d = 0; d < D; d++) {
      if (w4Applies(prep, f, d) && !on[f.p]![d])
        push({
          kind: "W4",
          ruleId: f.rule.id,
          p: f.p,
          q: f.index,
          month: prep.month[d]!,
          days: [d],
        });
    }
  }
  for (const pair of prep.p1) {
    for (let d = 0; d < D; d++) {
      if (!prep.locked[d] && on[pair.a]![d] && on[pair.b]![d])
        push({
          kind: "P1",
          ruleId: pair.rule.id,
          p: pair.a,
          q: pair.b,
          month: prep.month[d]!,
          days: [d],
        });
    }
  }
  const windows = (kind: "S1" | "S2", ruleId: string, len: number, rhs: number) => {
    for (let p = 0; p < P; p++) {
      for (let d = 0; d < D; d++) {
        const w = windowDays(prep, d, len);
        const worked = w.filter((i) => on[p]![i]);
        if (worked.length > rhs && w.some((i) => !prep.locked[i]))
          push({ kind, ruleId, p, q: null, month: prep.month[d]!, days: worked });
      }
    }
  };
  for (const s of prep.s1) if (s.hard) windows("S1", s.rule.id, s.k + 1, s.k);
  for (const s of prep.s2) if (s.hard) windows("S2", s.rule.id, s.rest + 1, 1);
  for (const s of prep.s5) {
    if (!s.hard) continue;
    for (let p = 0; p < P; p++) {
      for (let w = 0; w + 1 < prep.weekends.length; w++) {
        const a = prep.weekends[w]!;
        const b = prep.weekends[w + 1]!;
        if (addDays(a.key, 7) !== b.key) continue;
        const da = a.dayIdx.filter((d) => on[p]![d]);
        const db = b.dayIdx.filter((d) => on[p]![d]);
        if (da.length && db.length && [...a.dayIdx, ...b.dayIdx].some((d) => !prep.locked[d]))
          push({
            kind: "S5",
            ruleId: s.rule.id,
            p,
            q: null,
            month: Number(a.key.slice(5, 7)),
            days: [...da, ...db],
          });
      }
    }
  }
  for (const f of prep.fairness) {
    if (!f.hard) continue;
    for (let p = 0; p < P; p++) {
      const n = f.dayIdx.reduce((s, d) => s + (on[p]![d] ? 1 : 0), 0);
      if (n < f.targets.lo[p]! || n > f.targets.hi[p]!)
        push({ kind: "band", ruleId: f.rule.id, p, q: null, month: null, days: [] });
    }
  }
  return out;
}

export function countOn(on: Grid, p: number, days: readonly number[]) {
  let n = 0;
  for (const d of days) if (on[p]![d]) n++;
  return n;
}
