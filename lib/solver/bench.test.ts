/**
 * Solver benchmark (skipped unless BENCH is set). One core, one forked process:
 *
 *   BENCH=all taskset -c 0 pnpm vitest run lib/solver/bench.test.ts --pool=forks
 *   BENCH=team10 ...                                   (one scenario)
 *
 * Prints solve time, status, fairness spread, preferences honoured and peak memory (RSS and
 * the HiGHS Wasm heap).
 */
import { describe, it } from "vitest";
import { solveWithHighs } from "./index";
import { loadHighs } from "./highs";
import { dreamTeamRequest, syntheticTeamRequest } from "./fixtures";
import type { SolveRequest } from "@/lib/types";

const scenarios: Record<string, () => SolveRequest> = {
  dream3: dreamTeamRequest,
  team10: () => syntheticTeamRequest({ size: 10 }),
  team10x1: () =>
    syntheticTeamRequest({ size: 10, coverage: { weekday: 1, weekend: 1, holiday: 1 } }),
  team15: () =>
    syntheticTeamRequest({ size: 15, coverage: { weekday: 3, weekend: 2, holiday: 2 } }),
  xmas3: () => {
    const req = dreamTeamRequest();
    for (const m of req.members) req.availability[m.id]!["2027-12-25"] = "U";
    return req;
  },
  rest3: () => {
    const req = dreamTeamRequest();
    req.rules = req.rules.map((r) =>
      r.templateId === "S2" ? { ...r, hard: true, params: { restDays: 2 } } : r,
    );
    return req;
  },
};

const bench = process.env.BENCH;

async function main() {
  const names = !bench || bench === "all" ? Object.keys(scenarios) : bench.split(",");
  const highs = await loadHighs();
  for (const name of names) {
    const req = scenarios[name]!();
    let peak = process.memoryUsage().rss;
    const timer = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 50);
    const res = await solveWithHighs(req);
    clearInterval(timer);
    peak = Math.max(peak, process.memoryUsage().rss);
    const spread = res.fairness.map((f) => {
      const v = Object.values(f.actual);
      return `${f.ruleId.replace(/^.*-/, "")}:${Math.max(...v) - Math.min(...v)}`;
    });
    const honored = Object.values(res.stats).reduce((n, s) => n + s.prefHonored, 0);
    const total = Object.values(res.stats).reduce((n, s) => n + s.prefTotal, 0);
    console.log(
      [
        name.padEnd(9),
        `${req.members.length}p x ${req.days.length}d`,
        res.status.padEnd(8),
        `${res.solveMs} ms`.padStart(9),
        `spread ${spread.join(" ")}`,
        `prefs ${honored}/${total}`,
        `conflicts ${res.conflicts.length}`,
        `rss ${Math.round(peak / 1e6)} MB`,
        `wasm ${Math.round(highs.memoryBytes / 1e6)} MB`,
      ].join("  "),
    );
  }
}

describe.skipIf(!bench)("solver benchmark", () => {
  it("runs", main, 600_000);
});
