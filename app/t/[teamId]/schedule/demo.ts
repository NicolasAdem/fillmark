/**
 * The demo team ships without a schedule (it has no database). The first visit to a
 * schedule page solves the Dream Team's year once, in this process, and keeps two versions
 * in the in-memory store so every view (and the "what changed" diff) has something to show.
 * Never runs for real teams.
 */
import "server-only";
import { buildGenerateRequest, toScheduleRecord } from "@/lib/data/generate";
import { getStore } from "@/lib/data/store";
import type { GenerateSnapshot } from "@/lib/data/types";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import { solve } from "@/lib/solver";

const g = globalThis as unknown as { __fillmarkDemoSeed?: Promise<void> };

export function ensureDemoSchedules(teamId: string): Promise<void> {
  if (teamId !== DEMO_TEAM_ID) return Promise.resolve();
  g.__fillmarkDemoSeed ??= seed().catch((err) => {
    delete g.__fillmarkDemoSeed; // try again next visit
    console.error("[demo] could not build the sample schedule", err);
  });
  return g.__fillmarkDemoSeed;
}

async function seed() {
  const store = getStore(DEMO_TEAM_ID);
  if ((await store.listSchedules(DEMO_TEAM_ID)).length > 0) return;

  const [team, members, availability, holidays, rules, coverageOverrides, me] = await Promise.all([
    store.getTeam(DEMO_TEAM_ID),
    store.listMembers(DEMO_TEAM_ID),
    store.listAvailability(DEMO_TEAM_ID),
    store.listHolidays(DEMO_TEAM_ID),
    store.listRules(DEMO_TEAM_ID),
    store.listCoverageOverrides(DEMO_TEAM_ID),
    store.currentMember(DEMO_TEAM_ID),
  ]);
  if (!team) return;
  const snapshot: GenerateSnapshot = {
    team,
    members,
    availability,
    holidays,
    rules,
    coverageOverrides,
    previous: null,
    meId: me?.id ?? null,
  };

  // Version 1: the plain schedule.
  const req1 = buildGenerateRequest(snapshot, "2026-11-29");
  const res1 = await solve(req1, { solverUrl: "" });
  const v1 = await store.insertSchedule(DEMO_TEAM_ID, toScheduleRecord(req1, res1, snapshot));

  // Version 2: the first person asks to be off two of their summer days, the solver
  // re-plans around version 1 (ST1), so "what changed" has a real diff to show.
  const first = members[0];
  if (!first) return;
  const swapDates = Object.keys(v1.assignments)
    .filter((d) => d >= `${team.year}-05-01` && v1.assignments[d]?.includes(first.id))
    .slice(0, 2);
  const withLeave = {
    ...snapshot,
    availability: [
      ...availability,
      ...swapDates.map((date) => ({ member_id: first.id, date, state: "U" as const })),
    ],
    previous: { id: v1.id, version: v1.version, assignments: v1.assignments },
  };
  const req2 = buildGenerateRequest(withLeave, "2027-01-01");
  const res2 = await solve(req2, { solverUrl: "" });
  await store.insertSchedule(DEMO_TEAM_ID, toScheduleRecord(req2, res2, snapshot));
}
