/**
 * Instant feasibility checks on a prepared request. Pure, synchronous, browser-safe, a few
 * milliseconds for 15 people x 366 days. Each "error" is a proof that the hard rules can't
 * all hold; "warning"s are things the solver will quietly skip.
 *
 *   1. A day with fewer free people than needed.
 *   2. The tight rest pattern (e.g. 3 people, 1 per day, 2 hard rest days: everyone works
 *      exactly every third day, so any day off breaks it).
 *   3. Capacity vs demand with the rest bound: one person covers at most
 *      ceil(days / (rest + 1)) days (and n - floor(n / (k + 1)) with max k in a row).
 *   4. Hall's condition on every window of consecutive dates (the window with the largest
 *      shortfall is reported; ties go to the longer window, i.e. the whole stretch),
 *      then a max-flow over days x people with per-person yearly caps.
 *   5. Contradictory rules: two people fixed on a day they can't share, more fixed people
 *      than needed, a fixed day on an unavailable day, fixed days that break the
 *      in-a-row / rest rules or exceed the fairness band, too many prefer-not days.
 */
import { addDays } from "@/lib/dates";
import type { ConflictPatch, RuleParamsMap, UUID } from "@/lib/types";
import { dateListValue, type Issue, type IssueFix } from "./issues";
import { w4Applies, type Prepared } from "./prepare";

const MAX_DAY_ISSUES = 12;

/** Max days one person can work in `n` consecutive days under the hard rest rules. */
export function restCap(n: number, rest: number, maxInARow: number): number {
  let cap = n;
  if (rest > 0) cap = Math.min(cap, Math.ceil(n / (rest + 1)));
  if (maxInARow < Infinity) cap = Math.min(cap, n - Math.floor(n / (maxInARow + 1)));
  return cap;
}

export function hardRestParams(prep: Prepared) {
  const s2 = prep.s2.filter((s) => s.hard).sort((a, b) => b.rest - a.rest)[0];
  const s1 = prep.s1.filter((s) => s.hard).sort((a, b) => a.k - b.k)[0];
  return {
    rest: s2?.rest ?? 0,
    restRuleId: s2?.rule.id ?? null,
    maxInARow: s1?.k ?? Infinity,
    s1RuleId: s1?.rule.id ?? null,
  };
}

function rulePatch(
  ruleId: string,
  patch: Omit<Extract<ConflictPatch, { kind: "rule" }>, "kind" | "ruleId">,
): ConflictPatch {
  return { kind: "rule", ruleId, ...patch };
}

/** Fixes that relax the hard rest rules (used by several checks). */
export function restFixes(prep: Prepared): IssueFix[] {
  const { rest, restRuleId, maxInARow, s1RuleId } = hardRestParams(prep);
  const fixes: IssueFix[] = [];
  if (restRuleId) {
    fixes.push({
      code: "restAsPreference",
      values: {},
      patch: rulePatch(restRuleId, { hard: false }),
    });
    if (rest > 1)
      fixes.push({
        code: "fewerRestDays",
        values: { rest: rest - 1 },
        patch: rulePatch(restRuleId, { params: { restDays: rest - 1 } }),
      });
  }
  if (s1RuleId && maxInARow < 14 && rest === 0)
    fixes.push({
      code: "allowMoreInARow",
      values: { max: maxInARow + 1 },
      patch: rulePatch(s1RuleId, { params: { maxInARow: maxInARow + 1 } }),
    });
  return fixes;
}

/** Issues for days with fewer free people than needed (runs of days are merged). */
export function shortDayIssues(prep: Prepared, days: number[]): Issue[] {
  const runs: number[][] = [];
  for (const d of [...days].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    const prevDay = last?.[last.length - 1];
    if (last && prevDay !== undefined && addDays(prep.dates[prevDay]!, 1) === prep.dates[d])
      last.push(d);
    else runs.push([d]);
  }
  const c1 = prep.rules.find((r) => r.templateId === "C1");
  const coverage = c1 ? (c1.params as RuleParamsMap["C1"]) : null;
  return runs.map((run): Issue => {
    const free = (d: number) =>
      prep.members.map((_, p) => p).filter((p) => prep.cell[p]![d] !== "U");
    const tight = run.reduce((best, d) =>
      prep.required[d]! - free(d).length > prep.required[best]! - free(best).length ? d : best,
    );
    const freeIds = free(tight).map((p) => prep.members[p]!.id);
    const dates = run.map((d) => prep.dates[d]!);
    const minFree = Math.min(...run.map((d) => free(d).length));
    // Who is away on the tightest day (ask the first of them, by id).
    const away = prep.members.map((_, p) => p).filter((p) => prep.cell[p]![tight] === "U");
    const fixes: IssueFix[] = [
      run.length === 1
        ? {
            code: "lowerCoverage",
            values: { required: minFree, date: dates[0]! },
            patch: { kind: "coverage", dates, required: minFree },
          }
        : {
            code: "lowerCoverageMany",
            values: { required: minFree, count: run.length },
            patch: { kind: "coverage", dates, required: minFree },
          },
    ];
    const ask = away[0];
    if (ask !== undefined) {
      const askDates = run.filter((d) => prep.cell[ask]![d] === "U").map((d) => prep.dates[d]!);
      fixes.push(
        askDates.length === 1
          ? {
              code: "markAvailable",
              values: { name: prep.members[ask]!.name, date: askDates[0]! },
              patch: {
                kind: "availability",
                memberId: prep.members[ask]!.id,
                dates: askDates,
                state: "A",
              },
            }
          : {
              code: "markAvailableMany",
              values: { name: prep.members[ask]!.name, count: askDates.length },
              patch: {
                kind: "availability",
                memberId: prep.members[ask]!.id,
                dates: askDates,
                state: "A",
              },
            },
      );
    }
    const day = prep.days[tight]!;
    if (run.length === 1 && day.holidayName && coverage) {
      const normal = day.isWeekend ? coverage.weekend : coverage.weekday;
      if (normal <= free(tight).length && normal < prep.required[tight]!)
        fixes.push({
          code: "disableHoliday",
          values: { holiday: day.holidayName },
          patch: { kind: "holiday", date: day.date, enabled: false },
        });
    }
    const base = {
      severity: "error" as const,
      ruleId: prep.coverageRuleId,
      dates,
      memberIds: freeIds,
      fixes,
    };
    return run.length === 1
      ? {
          ...base,
          code: "notEnoughPeople" as const,
          values: {
            date: dates[0]!,
            available: free(tight).length,
            required: prep.required[tight]!,
          },
        }
      : {
          ...base,
          code: "notEnoughPeopleMany" as const,
          values: {
            count: run.length,
            start: dates[0]!,
            end: dates[dates.length - 1]!,
            date: prep.dates[tight]!,
            available: free(tight).length,
            required: prep.required[tight]!,
          },
        };
  });
}

/* ---------------------------------------------------------------------------------------- */

/** Dinic max-flow on a small graph. */
class Flow {
  private head: number[];
  private to: number[] = [];
  private cap: number[] = [];
  private next: number[] = [];
  constructor(private n: number) {
    this.head = new Array<number>(n).fill(-1);
  }
  add(u: number, v: number, c: number) {
    this.to.push(v, u);
    this.cap.push(c, 0);
    this.next.push(this.head[u]!, this.head[v]!);
    this.head[u] = this.to.length - 2;
    this.head[v] = this.to.length - 1;
  }
  max(s: number, t: number): number {
    let flow = 0;
    const level = new Array<number>(this.n);
    const it = new Array<number>(this.n);
    const bfs = () => {
      level.fill(-1);
      level[s] = 0;
      const q = [s];
      for (let i = 0; i < q.length; i++) {
        const u = q[i]!;
        for (let e = this.head[u]!; e >= 0; e = this.next[e]!) {
          if (this.cap[e]! > 0 && level[this.to[e]!]! < 0) {
            level[this.to[e]!] = level[u]! + 1;
            q.push(this.to[e]!);
          }
        }
      }
      return level[t]! >= 0;
    };
    const dfs = (u: number, f: number): number => {
      if (u === t) return f;
      for (; it[u]! >= 0; it[u] = this.next[it[u]!]!) {
        const e = it[u]!;
        const v = this.to[e]!;
        if (this.cap[e]! > 0 && level[v] === level[u]! + 1) {
          const got = dfs(v, Math.min(f, this.cap[e]!));
          if (got > 0) {
            this.cap[e]! -= got;
            this.cap[e ^ 1]! += got;
            return got;
          }
        }
      }
      return 0;
    };
    while (bfs()) {
      for (let i = 0; i < this.n; i++) it[i] = this.head[i]!;
      let f: number;
      while ((f = dfs(s, Infinity)) > 0) flow += f;
    }
    return flow;
  }
}

/* ---------------------------------------------------------------------------------------- */

export function precheckPrepared(prep: Prepared): Issue[] {
  const { P, D } = prep;
  const issues: Issue[] = [];
  const open = (d: number) => !prep.locked[d] && prep.required[d]! > 0;
  const freeCount = (d: number) => {
    let n = 0;
    for (let p = 0; p < P; p++) if (prep.cell[p]![d] !== "U") n++;
    return n;
  };

  // 1. Days with too few free people.
  const shortDays: number[] = [];
  for (let d = 0; d < D; d++) if (open(d) && freeCount(d) < prep.required[d]!) shortDays.push(d);
  issues.push(...shortDayIssues(prep, shortDays).slice(0, MAX_DAY_ISSUES));

  // Somebody never available (warning).
  for (let p = 0; p < P; p++) {
    if (D > 0 && prep.days.every((_, d) => prep.cell[p]![d] === "U"))
      issues.push({
        code: "nobodyAvailable",
        severity: "warning",
        ruleId: prep.coverageRuleId,
        dates: [],
        memberIds: [prep.members[p]!.id],
        values: { name: prep.members[p]!.name },
        fixes: [],
      });
  }

  // 2 + 3. Rest-rule capacity.
  const { rest, restRuleId, maxInARow, s1RuleId } = hardRestParams(prep);
  const effRest = Math.max(rest, maxInARow === 1 ? 1 : 0);
  const openDays = prep.days.map((_, d) => d).filter(open);
  const reqs = openDays.map((d) => prep.required[d]!);
  const uniform = reqs.length > 0 && reqs.every((r) => r === reqs[0]);
  let restExplained = false;
  if (effRest > 0 && uniform && openDays.length > effRest) {
    const c = reqs[0]!;
    const cycle = effRest + 1;
    const ruleId = (rest >= effRest ? restRuleId : s1RuleId) ?? prep.coverageRuleId;
    if (P === c * cycle) {
      // Every window of `cycle` days is full, so each person works on one fixed residue of
      // the calendar modulo `cycle`. A person Unavailable on some day of every residue
      // can't follow any pattern; with c = 1 the residues must also be shared out.
      const unavailable = openDays.reduce(
        (n, d) => n + prep.members.filter((_, p) => prep.cell[p]![d] === "U").length,
        0,
      );
      const blocked = prep.members.map((_, p) => {
        const res = new Set<number>();
        for (const d of openDays) if (prep.cell[p]![d] === "U") res.add(prep.ord[d]! % cycle);
        return res;
      });
      const stuck =
        blocked.some((b) => b.size === cycle) || (c === 1 && !residueMatching(blocked, cycle));
      issues.push({
        code: "restExact",
        severity: stuck ? "error" : "warning",
        ruleId,
        dates: [],
        memberIds: prep.members.map((m) => m.id),
        values: { people: P, required: c, rest: effRest, cycle, unavailable },
        fixes: restFixes(prep),
      });
      restExplained = true;
    } else if (P < c * cycle) {
      const span =
        (prep.ord[openDays[openDays.length - 1]!] ?? 0) - (prep.ord[openDays[0]!] ?? 0) + 1;
      const capacity = Math.min(P * restCap(span, rest, maxInARow), openDays.length * P);
      if (capacity < c * openDays.length)
        issues.push({
          code: "restTooTight",
          severity: "error",
          ruleId,
          dates: [],
          memberIds: prep.members.map((m) => m.id),
          values: { people: P, required: c, rest: effRest, capacity, demand: c * openDays.length },
          fixes: restFixes(prep),
        });
      restExplained = capacity < c * openDays.length;
    }
  }

  // 3 + 4. Hall's condition on windows of consecutive dates, demand capped by free people
  // per day (so single short days aren't reported twice).
  if (!restExplained && openDays.length > 0) {
    const need = prep.days.map((_, d) => (open(d) ? Math.min(prep.required[d]!, freeCount(d)) : 0));
    // prefix sums per person of free open days, and of demand, over calendar ordinals
    const span = (prep.ord[D - 1] ?? 0) + 1;
    const demandPre = new Float64Array(span + 1);
    const freePre = Array.from({ length: P }, () => new Int32Array(span + 1));
    for (let o = 0; o < span; o++) {
      const d = prep.byOrd[o]!;
      demandPre[o + 1] = demandPre[o]! + (d >= 0 ? need[d]! : 0);
      for (let p = 0; p < P; p++)
        freePre[p]![o + 1] =
          freePre[p]![o]! + (d >= 0 && open(d) && prep.cell[p]![d] !== "U" ? 1 : 0);
    }
    let worst: { a: number; b: number; deficit: number; demand: number; capacity: number } | null =
      null;
    for (let a = 0; a < span; a++) {
      for (let b = a + 1; b < span; b++) {
        const demand = demandPre[b + 1]! - demandPre[a]!;
        if (demand === 0) continue;
        const len = b - a + 1;
        const rc = restCap(len, rest, maxInARow);
        let capacity = 0;
        for (let p = 0; p < P; p++) capacity += Math.min(freePre[p]![b + 1]! - freePre[p]![a]!, rc);
        const deficit = demand - capacity;
        if (
          deficit > 0 &&
          (!worst ||
            deficit > worst.deficit ||
            (deficit === worst.deficit && len > worst.b - worst.a + 1))
        )
          worst = { a, b, deficit, demand, capacity };
      }
    }
    if (worst) {
      const first = prep.dates[0]!;
      const start = addDays(first, worst.a);
      const end = addDays(first, worst.b);
      const dates = prep.dates.filter((d) => d >= start && d <= end);
      const whole =
        worst.a <= (prep.ord[openDays[0]!] ?? 0) &&
        worst.b >= (prep.ord[openDays[openDays.length - 1]!] ?? 0);
      issues.push({
        code: whole ? "capacityYear" : "capacityWindow",
        severity: "error",
        ruleId: restRuleId ?? s1RuleId ?? prep.coverageRuleId,
        dates: whole ? [] : dates,
        memberIds: [],
        values: whole
          ? { demand: worst.demand, capacity: worst.capacity }
          : { start, end, demand: worst.demand, capacity: worst.capacity },
        fixes: [...restFixes(prep), ...(whole ? [] : [lowerWindow(prep, dates)])].slice(0, 3),
      });
    } else {
      // Max-flow with yearly per-person caps (availability, rest bound, hard F1 upper band).
      const f1 = prep.fairness.find((f) => f.template === "F1" && f.hard);
      const yearSpan = span;
      const S = 0;
      const T = 1;
      const g = new Flow(2 + P + D);
      let demand = 0;
      for (let p = 0; p < P; p++) {
        const lockedWork = prep.days.reduce(
          (n, _, d) => n + (prep.locked[d] && prep.lockedOn[p]![d] ? 1 : 0),
          0,
        );
        let cap = restCap(yearSpan, rest, maxInARow);
        if (f1) cap = Math.min(cap, Math.max(0, f1.targets.hi[p]! - lockedWork));
        g.add(S, 2 + p, cap);
        for (let d = 0; d < D; d++)
          if (open(d) && prep.cell[p]![d] !== "U") g.add(2 + p, 2 + P + d, 1);
      }
      for (let d = 0; d < D; d++) {
        if (!open(d)) continue;
        g.add(2 + P + d, T, need[d]!);
        demand += need[d]!;
      }
      const flow = g.max(S, T);
      if (flow < demand) {
        const fixes: IssueFix[] = [...restFixes(prep)];
        if (f1) {
          fixes.push({
            code: "widenBand",
            values: { band: f1.band + 1 },
            patch: rulePatch(f1.rule.id, { params: { band: f1.band + 1 } }),
          });
          fixes.push({
            code: "bandAsPreference",
            values: { label: "F1" },
            patch: rulePatch(f1.rule.id, { hard: false }),
          });
        }
        issues.push({
          code: "capacityYear",
          severity: "error",
          ruleId: f1?.rule.id ?? restRuleId ?? prep.coverageRuleId,
          dates: [],
          memberIds: [],
          values: { demand, capacity: flow },
          fixes: fixes.slice(0, 3),
        });
      }
    }
  }

  // 5. Contradictory rules.
  issues.push(...contradictions(prep));

  const rank = (i: Issue) => (i.severity === "error" ? 0 : 1);
  return issues
    .map((i, n) => [i, n] as const)
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
    .map(([i]) => i);
}

/** One fewer person on every day of a window. */
function lowerWindow(prep: Prepared, dates: string[]): IssueFix {
  const reqs = dates.map((d) => prep.required[prep.dates.indexOf(d)]!).filter((r) => r > 0);
  const required = Math.max(0, Math.min(...reqs) - 1);
  return {
    code: "lowerCoverageMany",
    values: { required, count: dates.length },
    patch: { kind: "coverage", dates, required },
  };
}

/** Can each person get a distinct residue class (mod cycle) they are never away on? */
function residueMatching(blocked: Set<number>[], cycle: number): boolean {
  const n = blocked.length;
  const used = new Array<boolean>(cycle).fill(false);
  const go = (p: number): boolean => {
    if (p === n) return true;
    for (let r = 0; r < cycle; r++) {
      if (used[r] || blocked[p]!.has(r)) continue;
      used[r] = true;
      if (go(p + 1)) return true;
      used[r] = false;
    }
    return false;
  };
  return go(0);
}

/** Precheck codes whose "error" is a proof of infeasibility (the solver may skip ahead). */
export const PROOF_CODES = new Set<Issue["code"]>([
  "notEnoughPeople",
  "notEnoughPeopleMany",
  "capacityWindow",
  "capacityYear",
  "restTooTight",
  "fixedApart",
  "fixedTooMany",
  "fixedInARow",
]);

function dropFixedDay(prep: Prepared, f: Prepared["w4"][number]): IssueFix {
  const all = (f.rule.params as RuleParamsMap["W4"]).fixedDays;
  return {
    code: "dropFixedDay",
    values: { name: prep.members[f.p]!.name, weekday: f.weekday },
    patch: {
      kind: "rule",
      ruleId: f.rule.id,
      params: {
        fixedDays: all
          .filter((_, i) => i !== f.index)
          .map((x) => ({ memberId: x.memberId, weekday: x.weekday })),
      },
    },
  };
}

function dropPair(prep: Prepared, pair: Prepared["p1"][number]): IssueFix {
  const all = (pair.rule.params as RuleParamsMap["P1"]).pairs;
  return {
    code: "dropPair",
    values: { names: `${prep.members[pair.a]!.name}|${prep.members[pair.b]!.name}` },
    patch: {
      kind: "rule",
      ruleId: pair.rule.id,
      params: { pairs: all.filter((_, i) => i !== pair.index).map(([a, b]) => [a, b]) },
    },
  };
}

export { dropFixedDay as dropFixedDayFix, dropPair as dropPairFix };

function contradictions(prep: Prepared): Issue[] {
  const { D } = prep;
  const out: Issue[] = [];
  const name = (p: number) => prep.members[p]!.name;
  const id = (p: number) => prep.members[p]!.id;

  // Fixed day on unavailable days (warning: availability wins, those days are skipped).
  for (const f of prep.w4) {
    const skipped: string[] = [];
    for (let d = 0; d < D; d++) {
      if (prep.locked[d] || prep.required[d]! <= 0 || prep.cell[f.p]![d] !== "U") continue;
      if (weekdayOf(prep.dates[d]!) === f.weekday) skipped.push(prep.dates[d]!);
    }
    if (skipped.length)
      out.push({
        code: "fixedUnavailable",
        severity: "warning",
        ruleId: f.rule.id,
        dates: skipped,
        memberIds: [id(f.p)],
        values: {
          name: name(f.p),
          weekday: f.weekday,
          count: skipped.length,
          dateList: dateListValue(skipped),
        },
        fixes: [
          {
            code: "markAvailableMany",
            values: { name: name(f.p), count: skipped.length },
            patch: { kind: "availability", memberId: id(f.p), dates: skipped, state: "A" },
          },
          dropFixedDay(prep, f),
        ],
      });
  }

  // Two people fixed on the same day but never allowed together.
  for (const pair of prep.p1) {
    for (const fa of prep.w4.filter((f) => f.p === pair.a)) {
      const fb = prep.w4.find((f) => f.p === pair.b && f.weekday === fa.weekday);
      if (!fb) continue;
      const dates = prep.dates.filter((_, d) => w4Applies(prep, fa, d) && w4Applies(prep, fb, d));
      if (!dates.length) continue;
      out.push({
        code: "fixedApart",
        severity: "error",
        ruleId: pair.rule.id,
        dates,
        memberIds: [id(pair.a), id(pair.b)],
        values: { names: `${name(pair.a)}|${name(pair.b)}`, weekday: fa.weekday },
        fixes: [dropPair(prep, pair), dropFixedDay(prep, fb), dropFixedDay(prep, fa)],
      });
    }
  }

  // More fixed people than needed on a day.
  const tooMany = new Map<
    string,
    { people: number[]; dates: string[]; required: number; weekday: number }
  >();
  for (let d = 0; d < D; d++) {
    const fixed = prep.w4.filter((f) => w4Applies(prep, f, d));
    const people = [...new Set(fixed.map((f) => f.p))].sort((a, b) => a - b);
    if (people.length <= prep.required[d]!) continue;
    const key = `${people.join(",")}|${prep.required[d]}`;
    const entry = tooMany.get(key) ?? {
      people,
      dates: [],
      required: prep.required[d]!,
      weekday: weekdayOf(prep.dates[d]!),
    };
    entry.dates.push(prep.dates[d]!);
    tooMany.set(key, entry);
  }
  for (const e of tooMany.values()) {
    const last = prep.w4.filter((f) => f.weekday === e.weekday && e.people.includes(f.p)).at(-1)!;
    out.push({
      code: "fixedTooMany",
      severity: "error",
      ruleId: last.rule.id,
      dates: e.dates,
      memberIds: e.people.map(id),
      values: { names: e.people.map(name).join("|"), weekday: e.weekday, required: e.required },
      fixes: [
        dropFixedDay(prep, last),
        {
          code: "lowerCoverageMany",
          values: { required: e.people.length, count: e.dates.length },
          patch: { kind: "coverage", dates: e.dates, required: e.people.length },
        },
      ],
    });
  }

  // Fixed days that break the hard in-a-row / rest rules by themselves.
  const { rest, maxInARow } = hardRestParams(prep);
  for (let p = 0; p < prep.P; p++) {
    const forced = prep.days.map((_, d) => prep.w4.some((f) => f.p === p && w4Applies(prep, f, d)));
    const days = forced.map((v, d) => (v ? d : -1)).filter((d) => d >= 0);
    if (days.length < 2) continue;
    let run = 1;
    let worstRun = 1;
    let runStart = days[0]!;
    let worstStart = days[0]!;
    let tooClose: number[] | null = null;
    for (let i = 1; i < days.length; i++) {
      const gap = prep.ord[days[i]!]! - prep.ord[days[i - 1]!]!;
      if (gap === 1) run++;
      else {
        run = 1;
        runStart = days[i]!;
      }
      if (run > worstRun) {
        worstRun = run;
        worstStart = runStart;
      }
      if (rest > 0 && gap <= rest && !tooClose) tooClose = [days[i - 1]!, days[i]!];
    }
    const mine = prep.w4.filter((f) => f.p === p);
    if (worstRun > maxInARow) {
      out.push({
        code: "fixedInARow",
        severity: "error",
        ruleId: mine[0]!.rule.id,
        dates: [],
        memberIds: [id(p)],
        values: { name: name(p), days: worstRun, date: prep.dates[worstStart]!, max: maxInARow },
        fixes: [
          ...restFixes(prep).filter((f) => f.code === "allowMoreInARow"),
          ...mine.slice(-1).map((f) => dropFixedDay(prep, f)),
        ],
      });
    } else if (tooClose) {
      const dates = tooClose.map((d) => prep.dates[d]!);
      out.push({
        code: "fixedInARow",
        severity: "error",
        ruleId: mine[0]!.rule.id,
        dates,
        memberIds: [id(p)],
        values: { name: name(p), days: 2, date: dates[0]!, max: 1 },
        fixes: [
          ...restFixes(prep).slice(0, 1),
          ...mine.slice(-1).map((f) => dropFixedDay(prep, f)),
        ],
      });
    }
    // More fixed days than the hard F1 band allows.
    const f1 = prep.fairness.find((f) => f.template === "F1" && f.hard);
    if (f1 && days.length > f1.targets.hi[p]!) {
      out.push({
        code: "fixedOverBand",
        severity: "error",
        ruleId: f1.rule.id,
        dates: [],
        memberIds: [id(p)],
        values: {
          name: name(p),
          weekday: mine[0]!.weekday,
          count: days.length,
          max: f1.targets.hi[p]!,
          label: "F1",
        },
        fixes: [
          ...mine.slice(-1).map((f) => dropFixedDay(prep, f)),
          {
            code: "widenBand",
            values: { band: Math.ceil(days.length - f1.targets.target[p]!) },
            patch: {
              kind: "rule",
              ruleId: f1.rule.id,
              params: { band: Math.ceil(days.length - f1.targets.target[p]!) },
            },
          },
        ],
      });
    }
  }

  // Too many prefer-not days in a month (warning: the rest count as Available).
  const a3 = prep.rules.find((r) => r.templateId === "A3");
  if (a3) {
    const max = (a3.params as RuleParamsMap["A3"]).maxPerMonth;
    for (const m of prep.members) {
      const marks = prep.req.availability[m.id] ?? {};
      const perMonth = new Map<number, number>();
      for (const [date, s] of Object.entries(marks)) {
        if (s === "PN")
          perMonth.set(Number(date.slice(5, 7)), (perMonth.get(Number(date.slice(5, 7))) ?? 0) + 1);
      }
      for (const [month, count] of [...perMonth.entries()].sort((a, b) => a[0] - b[0])) {
        if (count <= max) continue;
        out.push({
          code: "preferNotOverCap",
          severity: "warning",
          ruleId: a3.id,
          dates: [],
          memberIds: [m.id as UUID],
          values: { name: m.name, count, month, max },
          fixes: [
            {
              code: "raisePreferNotCap",
              values: { max: count },
              patch: { kind: "rule", ruleId: a3.id, params: { maxPerMonth: count } },
            },
          ],
        });
      }
    }
  }
  return out;
}

function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return js === 0 ? 7 : js;
}
