/**
 * MILP model of a Fillmark schedule.
 *
 * Decision: one binary x[p][d] per person and open day. Unavailable days, days nobody is
 * needed and locked days get no variable (locked days are constants taken from `previous`).
 *
 * Hard rules (linear constraints):
 *   C1  coverage            sum_p x[p][d] = required[d]
 *   F*  fairness band       lo[p] <= sum_{d in class} x[p][d] <= hi[p]       (targets.ts)
 *   S1  max days in a row   every window of k+1 calendar days: sum x <= k
 *   S2  rest days (if hard) every window of rest+1 days:       sum x <= 1
 *   S5  b2b weekends (hard) y[p][w] + y[p][w+1] <= 1, y linked both ways to the weekend's x
 *   W4  fixed weekday       x[p][d] = 1 on that weekday (skipped where p is Unavailable)
 *   P1  never together      x[a][d] + x[b][d] <= 1
 *
 * Objective tiers (minimise; base weights ~10x apart, scaled by request.weights):
 *   1 fairness spread (max - min deviation from target, per fairness rule)
 *   2 total deviation from target
 *   3 worst-off person's weighted missed preferences
 *   4 total weighted missed preferences (A2 weight per missed PW, A3 weight per worked PN)
 *   5 spacing comfort: soft S2 / S5 / S1 violations
 *   6 stability: Hamming distance to `previous` (10x for the first 28 open days)
 *
 * Elastic mode (conflict explanation): every hard rule instance at user granularity gets a
 * binary relax indicator r[g] (rule x person x month; unavailability per person per month;
 * coverage per day; fairness band per rule x person) that switches its rows off. x exists on
 * Unavailable days too, guarded by the person's unavailability group.
 */
import { addDays } from "@/lib/dates";
import { INF, LinearProgram } from "./lp";
import { canWork, w4Applies, windowDays, type Prepared } from "./prepare";

export const TIER = {
  spread: 10_000,
  deviation: 1_000,
  worstOff: 100,
  preference: 10,
  spacing: 1,
  stability: 0.1,
  /** Multiplier on stability for the first 28 open days. */
  nearTerm: 10,
  nearTermDays: 28,
} as const;

export type GroupKind = "coverage" | "unavailable" | "band" | "S1" | "S2" | "S5" | "W4" | "P1";

/** Elastic "full" objective: cost per unit of violation, far above every soft tier. */
export const SLACK_COST = 1_000_000;

/** Per-unit violation cost inside the "relax" objective (tie-breaker only). */
export const RELAX_EPSILON = 1e-4;

/** Cost of relaxing one instance; coverage is the last thing to give up. */
export const RELAX_WEIGHT: Record<GroupKind, number> = {
  coverage: 100,
  unavailable: 30,
  W4: 10,
  P1: 10,
  S1: 5,
  S2: 4,
  S5: 3,
  band: 2,
};

export interface Group {
  id: number;
  key: string;
  kind: GroupKind;
  ruleId: string;
  /** Person (or first person of a P1 pair). */
  p: number | null;
  /** Second person of a P1 pair; index into the fixedDays/pairs list for W4/P1. */
  q: number | null;
  month: number | null;
  /** Day index for coverage groups. */
  d: number | null;
  weight: number;
  /** Relax indicator column. */
  col: number;
  /** Columns whose positive value means this group is violated (slacks, U cells). */
  slacks: number[];
}

export interface BuildOptions {
  elastic: boolean;
  /** "full": the tiered objective. "relax": minimise weighted relaxed instances only. */
  objective: "full" | "relax";
}

export interface BuiltModel {
  lp: LinearProgram;
  /** x[p * D + d] = column, or -1 when the cell has no variable. */
  x: Int32Array;
  groups: Group[];
  /** Auxiliary columns with a function computing their value from a full column vector. */
  aux: Array<{ col: number; value: (v: Float64Array) => number }>;
  /** Normal mode only: a row with no variables can't hold, so the model is infeasible. */
  trivialInfeasible: boolean;
  opts: BuildOptions;
}

/** Column bounds the Expr activity bounds read (set per build; defaults to binaries). */
let bounds: { lb: readonly number[]; ub: readonly number[] } | null = null;

class Expr {
  idx: number[] = [];
  val: number[] = [];
  c = 0;
  private act(sign: 1 | -1) {
    let s = this.c;
    for (let i = 0; i < this.idx.length; i++) {
      const v = this.val[i]!;
      const lo = bounds?.lb[this.idx[i]!] ?? 0;
      const hi = bounds?.ub[this.idx[i]!] ?? 1;
      s += sign * v > 0 ? v * hi : v * lo;
    }
    return s;
  }
  maxAct() {
    return this.act(1);
  }
  minAct() {
    return this.act(-1);
  }
  eval(v: Float64Array) {
    let s = this.c;
    for (let i = 0; i < this.idx.length; i++) s += this.val[i]! * v[this.idx[i]!]!;
    return s;
  }
}

export function buildModel(prep: Prepared, opts: BuildOptions): BuiltModel {
  const { P, D } = prep;
  const lp = new LinearProgram();
  bounds = lp;
  const x = new Int32Array(P * D).fill(-1);
  const groups: Group[] = [];
  const groupByKey = new Map<string, Group>();
  const aux: BuiltModel["aux"] = [];
  const full = opts.objective === "full";
  let trivialInfeasible = false;

  const group = (
    kind: GroupKind,
    ruleId: string,
    p: number | null,
    q: number | null,
    month: number | null,
    d: number | null,
  ): Group | null => {
    if (!opts.elastic) return null;
    const key = `${kind}|${ruleId}|${p}|${q}|${month}|${d}`;
    let g = groupByKey.get(key);
    if (!g) {
      const weight = RELAX_WEIGHT[kind];
      const col = lp.addBinary();
      if (opts.objective === "relax") lp.cost_(col, weight, "relax");
      g = { id: groups.length, key, kind, ruleId, p, q, month, d, weight, col, slacks: [] };
      groups.push(g);
      groupByKey.set(key, g);
    }
    return g;
  };

  // --- decision variables ---------------------------------------------------------------
  for (let p = 0; p < P; p++) {
    for (let d = 0; d < D; d++) {
      if (prep.locked[d] || prep.required[d]! <= 0) continue;
      const u = prep.cell[p]![d] === "U";
      if (u && !opts.elastic) continue;
      x[p * D + d] = lp.addBinary();
    }
  }
  // Unavailability guards (elastic only).
  if (opts.elastic) {
    for (let p = 0; p < P; p++) {
      for (let d = 0; d < D; d++) {
        const c = x[p * D + d]!;
        if (c < 0 || prep.cell[p]![d] !== "U") continue;
        const g = group("unavailable", prep.coverageRuleId, p, null, prep.month[d]!, null)!;
        lp.addRow(-INF, 0, [c, g.col], [1, -1]);
        g.slacks.push(c);
        lp.cost_(c, (full ? SLACK_COST : RELAX_EPSILON) * g.weight, "slack");
      }
    }
  }

  const term = (e: Expr, p: number, d: number, coef = 1) => {
    const c = x[p * D + d]!;
    if (c >= 0) {
      e.idx.push(c);
      e.val.push(coef);
    } else if (prep.locked[d] && prep.lockedOn[p]![d]) {
      e.c += coef;
    }
  };
  /**
   * Elastic slack for group g: 0 <= s <= M * r[g]. In the "full" elastic objective each
   * unit of violation costs SLACK_COST x weight, so a relaxed schedule bends as little as
   * it can.
   */
  const slack = (g: Group, M: number, value: (v: Float64Array) => number) => {
    const s = lp.addVar(0, M);
    lp.addRow(-INF, 0, [s, g.col], [1, -M]);
    g.slacks.push(s);
    aux.push({ col: s, value: (v) => Math.min(M, Math.max(0, value(v))) });
    if (full) lp.cost_(s, SLACK_COST * g.weight, "slack");
    // In the "relax" objective a tiny per-unit cost makes even a timed-out incumbent bend
    // as little as it can (it never outweighs one relaxed instance).
    else if (opts.elastic) lp.cost_(s, RELAX_EPSILON * g.weight, "slack");
    return s;
  };
  /** e <= rhs, relaxable by g. */
  const le = (e: Expr, rhs: number, g: Group | null) => {
    if (e.maxAct() <= rhs) return;
    if (g) {
      const s = slack(g, e.maxAct() - rhs, (v) => e.eval(v) - rhs);
      lp.addRow(-INF, rhs - e.c, [...e.idx, s], [...e.val, -1]);
      return;
    }
    if (e.idx.length === 0) {
      trivialInfeasible = true;
      return;
    }
    lp.addRow(-INF, rhs - e.c, e.idx, e.val);
  };
  /** e >= rhs, relaxable by g. */
  const ge = (e: Expr, rhs: number, g: Group | null) => {
    if (e.minAct() >= rhs) return;
    if (g) {
      const s = slack(g, rhs - e.minAct(), (v) => rhs - e.eval(v));
      lp.addRow(rhs - e.c, INF, [...e.idx, s], [...e.val, 1]);
      return;
    }
    if (e.idx.length === 0 || e.maxAct() < rhs) {
      trivialInfeasible = true;
      if (e.idx.length === 0) return;
    }
    lp.addRow(rhs - e.c, INF, e.idx, e.val);
  };

  // --- C1 coverage ------------------------------------------------------------------------
  for (let d = 0; d < D; d++) {
    if (prep.locked[d]) continue;
    const need = prep.required[d]!;
    if (need <= 0) continue;
    const g = group("coverage", prep.coverageRuleId, null, null, prep.month[d]!, d);
    const e = new Expr();
    for (let p = 0; p < P; p++) term(e, p, d);
    if (g) {
      const lo = new Expr();
      lo.idx = [...e.idx];
      lo.val = [...e.val];
      ge(lo, need, g);
      le(e, need, g);
    } else {
      if (e.idx.length < need) trivialInfeasible = true;
      if (e.idx.length > 0) lp.addRow(need, need, e.idx, e.val);
    }
  }

  // --- W4 fixed days ----------------------------------------------------------------------
  for (const f of prep.w4) {
    for (let d = 0; d < D; d++) {
      if (!w4Applies(prep, f, d)) continue;
      const c = x[f.p * D + d]!;
      if (c < 0) continue;
      const g = group("W4", f.rule.id, f.p, f.index, prep.month[d]!, null);
      if (g) {
        const e = new Expr();
        e.idx = [c];
        e.val = [1];
        ge(e, 1, g);
      } else lp.lb[c] = 1;
    }
  }

  // --- P1 never on the same day -----------------------------------------------------------
  for (const pair of prep.p1) {
    for (let d = 0; d < D; d++) {
      const e = new Expr();
      term(e, pair.a, d);
      term(e, pair.b, d);
      if (e.idx.length === 0) continue;
      le(e, 1, group("P1", pair.rule.id, pair.a, pair.b, prep.month[d]!, null));
    }
  }

  // --- S1 / S2 sliding windows ------------------------------------------------------------
  const hardRest = Math.max(0, ...prep.s2.filter((s) => s.hard).map((s) => s.rest));
  const hardS1 = Math.min(Infinity, ...prep.s1.filter((s) => s.hard).map((s) => s.k));
  const windows = (kind: "S1" | "S2", ruleId: string, len: number, rhs: number, hard: boolean) => {
    for (let p = 0; p < P; p++) {
      for (let d = 0; d < D; d++) {
        const e = new Expr();
        for (const i of windowDays(prep, d, len)) term(e, p, i);
        if (e.idx.length === 0 || e.maxAct() <= rhs) continue;
        if (hard) {
          le(e, rhs, group(kind, ruleId, p, null, prep.month[d]!, null));
        } else if (full) {
          const v = lp.addVar(0, INF);
          lp.cost_(v, TIER.spacing, "spacing");
          const snapshot = e;
          aux.push({ col: v, value: (vals) => Math.max(0, snapshot.eval(vals) - rhs) });
          lp.addRow(-INF, rhs - e.c, [...e.idx, v], [...e.val, -1]);
        }
      }
    }
  };
  for (const s of prep.s1) {
    // In normal mode a hard rest rule already forbids consecutive days.
    if (!opts.elastic && s.hard && hardRest >= 1) continue;
    if (!opts.elastic && !s.hard && (hardRest >= 1 || hardS1 <= s.k)) continue;
    windows("S1", s.rule.id, s.k + 1, s.k, s.hard);
  }
  for (const s of prep.s2) {
    if (!opts.elastic && !s.hard && (hardRest >= s.rest || (s.rest === 1 && hardS1 <= 1))) continue;
    windows("S2", s.rule.id, s.rest + 1, 1, s.hard);
  }

  // --- S5 weekends ------------------------------------------------------------------------
  if (prep.s5.length > 0) {
    const y: number[][] = []; // y[p][w] column
    for (let p = 0; p < P; p++) {
      y.push(
        prep.weekends.map((w) => {
          const e = new Expr();
          for (const d of w.dayIdx) term(e, p, d);
          if (e.idx.length === 0) {
            const c = Math.min(1, e.c);
            return lp.addVar(c, c);
          }
          const col = lp.addVar(0, 1);
          // y >= each day, y <= sum of days
          e.idx.forEach((xc, k) => lp.addRow(0, INF, [col, xc], [1, -e.val[k]!]));
          if (e.c > 0) lp.lb[col] = 1;
          lp.addRow(-INF, e.c, [col, ...e.idx], [1, ...e.val.map((v) => -v)]);
          aux.push({ col, value: (vals) => Math.min(1, e.eval(vals)) });
          return col;
        }),
      );
    }
    for (const s of prep.s5) {
      if (!s.hard && !full) continue;
      for (let p = 0; p < P; p++) {
        for (let w = 0; w + 1 < prep.weekends.length; w++) {
          const a = prep.weekends[w]!;
          const b = prep.weekends[w + 1]!;
          if (addDays(a.key, 7) !== b.key) continue;
          const ya = y[p]![w]!;
          const yb = y[p]![w + 1]!;
          if (lp.ub[ya] === 0 || lp.ub[yb] === 0) continue;
          if (s.hard) {
            const g = group("S5", s.rule.id, p, null, Number(a.key.slice(5, 7)), null);
            const e = new Expr();
            e.idx = [ya, yb];
            e.val = [1, 1];
            le(e, 1, g);
          } else {
            const z = lp.addVar(0, INF);
            lp.cost_(z, TIER.spacing, "spacing");
            aux.push({ col: z, value: (vals) => Math.max(0, vals[ya]! + vals[yb]! - 1) });
            lp.addRow(-INF, 1, [ya, yb, z], [1, 1, -1]);
          }
        }
      }
    }
  }

  // --- F1/F2/F3 fairness ------------------------------------------------------------------
  const mf = prep.mult.fairness;
  for (const f of prep.fairness) {
    const t = f.targets;
    // One integer count column per person: the long sum appears in a single row, and every
    // band / spread / deviation row below touches only the count (much faster root node).
    const exprs = Array.from({ length: P }, (_, p) => {
      const raw = new Expr();
      for (const d of f.dayIdx) term(raw, p, d);
      if (raw.idx.length <= 1) return raw;
      const n = lp.addVar(raw.minAct(), raw.maxAct(), 0, true);
      lp.addRow(-raw.c, -raw.c, [...raw.idx, n], [...raw.val, -1]);
      aux.push({ col: n, value: (v) => raw.eval(v) });
      const e = new Expr();
      e.idx = [n];
      e.val = [1];
      return e;
    });
    if (f.hard) {
      for (let p = 0; p < P; p++) {
        const e = exprs[p]!;
        const g = group("band", f.rule.id, p, null, null, null);
        if (g) {
          const lo = new Expr();
          lo.idx = [...e.idx];
          lo.val = [...e.val];
          lo.c = e.c;
          ge(lo, t.lo[p]!, g);
          const hi = new Expr();
          hi.idx = [...e.idx];
          hi.val = [...e.val];
          hi.c = e.c;
          le(hi, t.hi[p]!, g);
        } else if (e.idx.length > 0) {
          if (e.minAct() > t.hi[p]! || e.maxAct() < t.lo[p]!) trivialInfeasible = true;
          lp.addRow(t.lo[p]! - e.c, t.hi[p]! - e.c, e.idx, e.val);
        } else if (e.c < t.lo[p]! || e.c > t.hi[p]!) {
          trivialInfeasible = true;
        }
      }
    }
    if (!full || mf <= 0) continue;
    // Spread: integer max/min of (count - floor(target)). For equal targets this is plain
    // "most days minus fewest days"; integrality gives the LP a useful bound.
    const floorT = t.target.map((v) => Math.floor(v + 1e-9));
    const frac = t.target.map((v, p) => v - floorT[p]!);
    const hi = lp.addVar(-INF, INF, 0, true);
    const lo = lp.addVar(-INF, INF, 0, true);
    lp.cost_(hi, TIER.spread * mf, "spread");
    lp.cost_(lo, -TIER.spread * mf, "spread");
    const shifted = (v: Float64Array, p: number) => exprs[p]!.eval(v) - floorT[p]!;
    aux.push({ col: hi, value: (v) => Math.max(...exprs.map((_, p) => shifted(v, p))) });
    aux.push({ col: lo, value: (v) => Math.min(...exprs.map((_, p) => shifted(v, p))) });
    // Deviation |count - target| as the convex interpolation over integer counts:
    //   dev = r + (1 - 2r)(count - f) + 2r * above + (2 - 2r) * below,
    //   above >= count - (f + 1), below >= f - count. Exact at integers, tight LP bound.
    for (let p = 0; p < P; p++) {
      const e = exprs[p]!;
      const f0 = floorT[p]!;
      const r = frac[p]!;
      const wDev = TIER.deviation * mf;
      e.idx.forEach((c, k) => lp.cost_(c, wDev * (1 - 2 * r) * e.val[k]!, "deviation"));
      lp.offset_(wDev * (r + (1 - 2 * r) * (e.c - f0)), "deviation");
      const above = lp.addVar(0, INF);
      const below = lp.addVar(0, INF);
      lp.cost_(above, wDev * 2 * r, "deviation");
      lp.cost_(below, wDev * (2 - 2 * r), "deviation");
      aux.push({ col: above, value: (v) => Math.max(0, e.eval(v) - f0 - 1) });
      aux.push({ col: below, value: (v) => Math.max(0, f0 - e.eval(v)) });
      if (e.idx.length > 0) {
        lp.addRow(-INF, f0 + 1 - e.c, [...e.idx, above], [...e.val, -1]);
        lp.addRow(f0 - e.c, INF, [...e.idx, below], [...e.val, 1]);
        lp.addRow(-INF, f0 - e.c, [...e.idx, hi], [...e.val, -1]);
        lp.addRow(f0 - e.c, INF, [...e.idx, lo], [...e.val, -1]);
      } else {
        lp.lb[above] = lp.ub[above] = Math.max(0, e.c - f0 - 1);
        lp.lb[below] = lp.ub[below] = Math.max(0, f0 - e.c);
        lp.addRow(e.c - f0, INF, [hi], [1]);
        lp.addRow(-INF, e.c - f0, [lo], [1]);
      }
    }
    // Subtract the unavoidable part so mip_rel_gap measures what can still improve.
    const R = frac.reduce((a, b) => a + b, 0);
    const k = Math.round(R);
    const sorted = [...frac].sort((a, b) => b - a);
    const devFloor = sorted.reduce((s, r, i) => s + (i < k ? 1 - r : r), 0);
    // Valid cut: the shifted counts are integers summing to R; if 0 < R < P they can't all
    // be equal, so max - min >= 1.
    const spreadFloor = k > 0 && k < P ? 1 : 0;
    if (spreadFloor) lp.addRow(1, INF, [hi, lo], [1, -1]);
    lp.offset_(-TIER.deviation * mf * devFloor, "deviation");
    lp.offset_(-TIER.spread * mf * spreadFloor, "spread");
  }

  // --- A2/A3 preferences ------------------------------------------------------------------
  const mp = prep.mult.preferences;
  if (full && mp > 0) {
    const wPW = prep.prefWeightPW;
    const wPN = prep.prefWeightPN;
    const missed: Expr[] = [];
    for (let p = 0; p < P; p++) {
      const e = new Expr();
      for (let d = 0; d < D; d++) {
        const s = prep.cell[p]![d];
        if (s !== "PW" && s !== "PN") continue;
        const c = x[p * D + d]!;
        if (s === "PW" && wPW > 0) {
          if (c >= 0) {
            e.idx.push(c);
            e.val.push(-wPW);
            e.c += wPW;
          } else if (!(prep.locked[d] && prep.lockedOn[p]![d])) {
            e.c += wPW;
          }
        } else if (s === "PN" && wPN > 0) {
          if (c >= 0) {
            e.idx.push(c);
            e.val.push(wPN);
          } else if (prep.locked[d] && prep.lockedOn[p]![d]) {
            e.c += wPN;
          }
        }
      }
      missed.push(e);
      e.idx.forEach((c, k) => lp.cost_(c, TIER.preference * mp * e.val[k]!, "preferences"));
      lp.offset_(TIER.preference * mp * e.c, "preferences");
    }
    if (missed.some((e) => e.idx.length > 0)) {
      const worst = lp.addVar(0, INF);
      lp.cost_(worst, TIER.worstOff * mp, "worstOff");
      aux.push({ col: worst, value: (v) => Math.max(0, ...missed.map((e) => e.eval(v))) });
      for (const e of missed) {
        if (e.idx.length === 0 && e.c === 0) continue;
        lp.addRow(-INF, -e.c, [...e.idx, worst], [...e.val, -1]);
      }
    }
  }

  // --- ST1 stability ----------------------------------------------------------------------
  const ms = prep.mult.stability;
  if (full && prep.stability && prep.prevOn && ms > 0) {
    for (let p = 0; p < P; p++) {
      for (let d = 0; d < D; d++) {
        const c = x[p * D + d]!;
        if (c < 0) continue;
        const near = d - prep.firstOpen < TIER.nearTermDays ? TIER.nearTerm : 1;
        const w = TIER.stability * ms * near;
        if (prep.prevOn[p]![d]) {
          lp.cost_(c, -w, "stability");
          lp.offset_(w, "stability");
        } else {
          lp.cost_(c, w, "stability");
        }
      }
    }
  }

  return { lp, x, groups, aux, trivialInfeasible, opts };
}

/** Full column vector for an assignment on[p][d] (aux columns computed, relax cols = 0). */
export function startVector(
  model: BuiltModel,
  prep: Prepared,
  on: (p: number, d: number) => boolean,
): Float64Array {
  const v = new Float64Array(model.lp.numCols);
  for (let p = 0; p < prep.P; p++) {
    for (let d = 0; d < prep.D; d++) {
      const c = model.x[p * prep.D + d]!;
      if (c >= 0) v[c] = on(p, d) ? 1 : 0;
    }
  }
  for (const a of model.aux) v[a.col] = a.value(v);
  for (const g of model.groups) v[g.col] = g.slacks.some((c) => v[c]! > 1e-9) ? 1 : 0;
  return v;
}

/** Groups whose rules a schedule actually breaks (relax indicator forced to 1). */
export function violatedGroups(
  model: BuiltModel,
  prep: Prepared,
  on: (p: number, d: number) => boolean,
): Group[] {
  const v = startVector(model, prep, on);
  return model.groups.filter((g) => v[g.col]! > 0.5);
}

/** Decode x columns into on[p][d] (locked days from `previous`). */
export function decode(model: BuiltModel, prep: Prepared, col: ArrayLike<number>): boolean[][] {
  return Array.from({ length: prep.P }, (_, p) =>
    Array.from({ length: prep.D }, (_, d) => {
      if (prep.locked[d]) return prep.lockedOn[p]![d]!;
      const c = model.x[p * prep.D + d]!;
      return c >= 0 && col[c]! > 0.5;
    }),
  );
}

export { canWork };
