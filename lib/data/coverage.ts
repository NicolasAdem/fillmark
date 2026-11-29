import "server-only";
import type { TeamRow } from "@/lib/types";
import type { Store } from "./store";

type CoverageColumns = Pick<TeamRow, "coverage_weekday" | "coverage_weekend" | "coverage_holiday">;

/**
 * Team columns are the source of truth for "people needed" (SPEC 5.2); the C1 rule row only
 * mirrors them for its card. Write both so they never disagree.
 */
export async function saveCoverage(
  store: Store,
  teamId: string,
  update: Partial<CoverageColumns>,
): Promise<void> {
  const team = await store.getTeam(teamId);
  if (!team) return;
  await store.updateTeam(teamId, update);
  const next = { ...team, ...update };
  await store
    .upsertRule(teamId, "C1", {
      params: {
        weekday: next.coverage_weekday,
        weekend: next.coverage_weekend,
        holiday: next.coverage_holiday,
      },
    })
    .catch(() => undefined); // The card still reads the team columns if the mirror row is missing.
}
