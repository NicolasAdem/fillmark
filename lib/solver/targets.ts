/**
 * Fairness targets and hard bands for F1/F2/F3. Pure and browser-safe: the model builder,
 * the stats report and the precheck all use these numbers, so "ok" in the fairness report
 * means exactly what the solver enforced.
 *
 * - Target (ideal count per person):
 *   - F1 with `proportional`: total demand split in proportion to each person's available
 *     days (days with at least one person needed that they did not mark Unavailable).
 *   - F1 without `proportional`, F2 and F3: an equal split, except that nobody's share can
 *     exceed what they are available for; the rest is shared equally by everyone else
 *     ("water-filling"). With no unavailability this is plain demand / people.
 * - Band: the person's count must lie within `band` of the target. Because counts are
 *   integers and targets are not, the band always admits floor(target) and ceil(target), so
 *   band 0 means "as equal as integers allow".
 */
import type { RuleTemplateId, SolveRequest, UUID } from "@/lib/types";

export type FairnessTemplate = Extract<RuleTemplateId, "F1" | "F2" | "F3">;

export function isFairnessTemplate(id: RuleTemplateId): id is FairnessTemplate {
  return id === "F1" || id === "F2" || id === "F3";
}

/** Does day `d` belong to the class a fairness template counts? */
export function inClass(
  template: FairnessTemplate,
  day: { isWeekend: boolean; holidayName?: string },
) {
  if (template === "F2") return day.isWeekend;
  if (template === "F3") return day.holidayName !== undefined;
  return true;
}

/** Split `demand` equally, capped by each person's availability (max-min fair). */
export function waterFill(demand: number, caps: readonly number[]): number[] {
  const n = caps.length;
  const out = new Array<number>(n).fill(0);
  if (n === 0 || demand <= 0) return out;
  const totalCap = caps.reduce((a, b) => a + b, 0);
  if (totalCap <= demand) return caps.map((c) => c);
  const order = caps.map((c, i) => [c, i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let remaining = demand;
  let left = n;
  for (const [cap, i] of order) {
    const share = remaining / left;
    const v = Math.min(cap, share);
    out[i] = v;
    remaining -= v;
    left--;
  }
  return out;
}

export function proportionalSplit(demand: number, weights: readonly number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return weights.map(() => 0);
  return weights.map((w) => (demand * w) / total);
}

const EPS = 1e-9;

/** Integer bounds [lo, hi] for a count with fractional `target` and tolerance `band`. */
export function bandBounds(target: number, band: number): [number, number] {
  const lo = Math.max(0, Math.min(Math.floor(target + EPS), Math.ceil(target - band - EPS)));
  const hi = Math.max(Math.ceil(target - EPS), Math.floor(target + band + EPS));
  return [lo, hi];
}

export interface ClassTargets {
  template: FairnessTemplate;
  /** People needed across the class (locked days count what was actually assigned). */
  demand: number;
  /** Days in the class. */
  days: number;
  /** Per member, in `memberIds` order. */
  memberIds: UUID[];
  available: number[];
  target: number[];
  lo: number[];
  hi: number[];
}

/**
 * Targets for one fairness rule. `demandOf(dateIndex)` lets the solver count locked days at
 * their actual staffing; by default each day contributes `required`.
 */
export function classTargets(
  req: Pick<SolveRequest, "days" | "members" | "availability">,
  template: FairnessTemplate,
  band: number,
  proportional: boolean,
  demandOf: (dayIndex: number) => number = (i) => req.days[i]!.required,
): ClassTargets {
  const memberIds = req.members.map((m) => m.id);
  const available = memberIds.map(() => 0);
  let demand = 0;
  let days = 0;
  req.days.forEach((day, i) => {
    if (!inClass(template, day)) return;
    days++;
    const need = demandOf(i);
    demand += need;
    if (need <= 0) return;
    memberIds.forEach((id, p) => {
      if (req.availability[id]?.[day.date] !== "U") available[p]!++;
    });
  });
  const target =
    template === "F1" && proportional
      ? proportionalSplit(demand, available)
      : waterFill(demand, available);
  const bounds = target.map((t) => bandBounds(t, band));
  return {
    template,
    demand,
    days,
    memberIds,
    available,
    target,
    lo: bounds.map((b) => b[0]),
    hi: bounds.map((b) => b[1]),
  };
}
