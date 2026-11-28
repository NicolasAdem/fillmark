/**
 * STUB scheduler: a greedy round-robin that respects Unavailable days, hard S1 (max days in
 * a row) when it can, preferences as tie-breakers, and locked past days.
 *
 * Agent 1 (solver) replaces this with the HiGHS model in lib/solver/. It exists so every
 * other surface can be built against real-shaped data today.
 */
import { addDays } from "@/lib/dates";
import { formatDate } from "@/lib/i18n/format";
import { getTranslator } from "@/lib/i18n/translator";
import type {
  Assignments,
  Conflict,
  RuleParamsMap,
  SolveRequest,
  SolveResponse,
  UUID,
} from "@/lib/types";
import { computeFairness, computeStats, countChangedCells } from "./stats";

export function roundRobin(req: SolveRequest): Omit<SolveResponse, "solveMs"> {
  const t = getTranslator("solver");
  const memberIds = req.members.map((m) => m.id);
  const known = new Set(memberIds);
  const s1 = req.rules.find((r) => r.templateId === "S1");
  const maxInARow = s1 ? (s1.params as RuleParamsMap["S1"]).maxInARow : Infinity;
  const coverageRule = req.rules.find((r) => r.templateId === "C1")?.id ?? "C1";

  const assignments: Assignments = {};
  const total: Record<UUID, number> = Object.fromEntries(memberIds.map((id) => [id, 0]));
  const streak: Record<UUID, number> = Object.fromEntries(memberIds.map((id) => [id, 0]));
  const conflicts: Conflict[] = [];
  let cursor = 0;
  let prevDate: string | null = null;

  for (const day of req.days) {
    const consecutive = prevDate !== null && addDays(prevDate, 1) === day.date;
    if (!consecutive) for (const id of memberIds) streak[id] = 0;

    let chosen: UUID[];
    const locked =
      req.lockedUntil && req.previous && day.date <= req.lockedUntil
        ? (req.previous[day.date] ?? []).filter((id) => known.has(id))
        : null;

    if (locked) {
      chosen = locked;
    } else {
      const order = memberIds.map((_, i) => memberIds[(cursor + i) % memberIds.length]!);
      const free = order.filter((id) => req.availability[id]?.[day.date] !== "U");
      const rank = (id: UUID) => {
        const mark = req.availability[id]?.[day.date];
        const tooLong = streak[id]! >= maxInARow ? 1000 : 0;
        const pref = mark === "PW" ? -2 : mark === "PN" ? 3 : 0;
        return tooLong + pref + total[id]! * 0.5;
      };
      chosen = [...free].sort((a, b) => rank(a) - rank(b)).slice(0, day.required);
      cursor = (cursor + 1) % Math.max(1, memberIds.length);

      if (free.length < day.required) {
        const date = formatDate(day.date, "short");
        conflicts.push({
          ruleId: coverageRule,
          dates: [day.date],
          memberIds: free,
          message: t("conflicts.notEnoughPeople", {
            date,
            available: free.length,
            required: day.required,
          }),
          fixes: [
            {
              label: t("fixes.lowerCoverage", { required: free.length, date }),
              patch: { kind: "coverage", dates: [day.date], required: free.length },
            },
          ],
        });
      }
    }

    assignments[day.date] = chosen;
    for (const id of memberIds) {
      if (chosen.includes(id)) {
        total[id]!++;
        streak[id]!++;
      } else {
        streak[id] = 0;
      }
    }
    prevDate = day.date;
  }

  const stats = computeStats(req, assignments);
  const fairness = computeFairness(req, stats);
  // A greedy stub can't guarantee hard fairness bands; say so honestly.
  const hardIds = new Set(req.rules.filter((r) => r.hard).map((r) => r.id));
  const brokenRules = fairness
    .filter((f) => !f.ok && hardIds.has(f.ruleId))
    .map((f) => ({ ruleId: f.ruleId, dates: [], message: `${f.label}: ${t("stub")}` }));

  return {
    status: conflicts.length ? "infeasible" : brokenRules.length ? "relaxed" : "feasible",
    assignments,
    stats,
    fairness,
    conflicts,
    ...(brokenRules.length ? { brokenRules } : {}),
    changedCells: countChangedCells(req.previous, assignments),
  };
}
