/**
 * Greedy day-by-day schedule used as a MIP warm start (and as a last-resort answer if HiGHS
 * finds nothing in time). It respects Unavailable days and the hard rules where it can, and
 * paces everyone towards their fairness targets.
 */
import { addDays } from "@/lib/dates";
import type { Grid } from "./check";
import { w4Applies, type Prepared } from "./prepare";

/**
 * @param followPrevious keep `previous` wherever the rules still allow it (regeneration
 *   warm start: few changed cells).
 */
export function greedy(prep: Prepared, followPrevious = false): Grid {
  const { P, D } = prep;
  const on: Grid = Array.from({ length: P }, (_, p) =>
    Array.from({ length: D }, (_, d) => prep.locked[d]! && prep.lockedOn[p]![d]!),
  );
  const hardK = Math.min(Infinity, ...prep.s1.filter((s) => s.hard).map((s) => s.k));
  const hardRest = Math.max(0, ...prep.s2.filter((s) => s.hard).map((s) => s.rest));
  const softRest = Math.max(0, ...prep.s2.filter((s) => !s.hard).map((s) => s.rest));
  const hardS5 = prep.s5.some((s) => s.hard);
  const softS5 = prep.s5.some((s) => !s.hard);

  // Fairness pacing: count so far vs target scaled by the share of demand already passed.
  const classes = prep.fairness.map((f) => {
    const inClass = new Uint8Array(D);
    for (const d of f.dayIdx) inClass[d] = 1;
    return { f, inClass, count: new Array<number>(P).fill(0), seen: 0 };
  });
  const weekendIndex = new Map(prep.weekends.map((w, i) => [w.key, i]));
  const workedWeekend = Array.from({ length: P }, () => new Uint8Array(prep.weekends.length));

  const worked = (p: number, d: number, back: number) => {
    const o = prep.ord[d]! - back;
    if (o < 0) return false;
    const i = prep.byOrd[o]!;
    return i >= 0 && on[p]![i]!;
  };

  for (let d = 0; d < D; d++) {
    const need = prep.required[d]!;
    const wk = prep.weekend[d];
    const wIdx = wk ? weekendIndex.get(wk) : undefined;
    const prevW = wk ? weekendIndex.get(addDays(wk, -7)) : undefined;
    for (const c of classes) if (c.inClass[d]) c.seen += prep.required[d]!;

    if (!prep.locked[d] && need > 0) {
      const chosen: number[] = [];
      const forced = prep.w4.filter((f) => w4Applies(prep, f, d)).map((f) => f.p);
      const blocked = (p: number) => {
        if (prep.cell[p]![d] === "U") return true;
        if (hardK < Infinity) {
          let streak = 0;
          while (streak <= hardK && worked(p, d, streak + 1)) streak++;
          if (streak >= hardK) return true;
        }
        for (let b = 1; b <= hardRest; b++) if (worked(p, d, b)) return true;
        if (hardS5 && prevW !== undefined && workedWeekend[p]![prevW]) return true;
        for (const pair of prep.p1) {
          const other = pair.a === p ? pair.b : pair.b === p ? pair.a : -1;
          if (other >= 0 && chosen.includes(other)) return true;
        }
        for (const c of classes)
          if (c.f.hard && c.inClass[d] && c.count[p]! >= c.f.targets.hi[p]!) return true;
        return false;
      };
      const score = (p: number) => {
        let s = 0;
        for (const c of classes) {
          if (!c.inClass[d]) continue;
          const t = c.f.targets;
          const frac = t.demand > 0 ? c.seen / t.demand : 1;
          const behind = t.target[p]! * frac - c.count[p]!;
          s -= (c.f.template === "F1" ? 10 : 6) * behind;
        }
        const cell = prep.cell[p]![d];
        if (cell === "PW") s -= 3;
        if (cell === "PN") s += 4;
        for (let b = 1; b <= softRest; b++) if (worked(p, d, b)) s += 5;
        if (softS5 && prevW !== undefined && workedWeekend[p]![prevW]) s += 3;
        if (prep.prevOn?.[p]![d]) s -= followPrevious ? 1000 : 2;
        return s;
      };
      for (const p of forced) if (!chosen.includes(p) && chosen.length < need) chosen.push(p);
      const pool = Array.from({ length: P }, (_, p) => p)
        .filter((p) => !chosen.includes(p) && prep.cell[p]![d] !== "U")
        .map((p) => ({ p, s: score(p) }))
        .sort((a, b) => a.s - b.s || a.p - b.p);
      for (const { p } of pool) {
        if (chosen.length >= need) break;
        if (!blocked(p)) chosen.push(p);
      }
      // Still short: fill with anyone available, even if a soft-ish hard rule bends.
      for (const { p } of pool) {
        if (chosen.length >= need) break;
        if (!chosen.includes(p)) chosen.push(p);
      }
      for (const p of chosen) on[p]![d] = true;
    }

    for (let p = 0; p < P; p++) {
      if (!on[p]![d]) continue;
      for (const c of classes) if (c.inClass[d]) c.count[p]!++;
      if (wIdx !== undefined) workedWeekend[p]![wIdx] = 1;
    }
  }
  return on;
}
