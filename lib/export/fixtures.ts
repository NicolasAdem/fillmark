import type { ExportInput } from "./types";

export const ANNA = "a0000000-0000-4000-8000-000000000001";
export const BEN = "a0000000-0000-4000-8000-000000000002";
export const CHLOE = "a0000000-0000-4000-8000-000000000003";

/** A small, hand-checkable year: a handful of shifts, one holiday, one two-person day. */
export function sampleInput(overrides: Partial<ExportInput> = {}): ExportInput {
  return {
    teamId: "11111111-2222-4333-8444-555555555555",
    teamName: "Dream Team",
    year: 2027,
    country: "US",
    weekStart: 7,
    members: [
      { id: ANNA, name: "Anna", color: "indigo" },
      { id: BEN, name: "Ben", color: "teal" },
      { id: CHLOE, name: "Chloe", color: "rose" },
    ],
    assignments: {
      "2027-01-01": [ANNA],
      "2027-01-02": [BEN],
      "2027-01-03": [CHLOE, ANNA],
      "2027-07-04": [BEN],
      "2027-12-25": [CHLOE],
    },
    stats: {
      [ANNA]: {
        total: 2,
        weekends: 1,
        holidays: 1,
        hours: 48,
        prefHonored: 3,
        prefTotal: 4,
        longestStreak: 1,
      },
      [BEN]: {
        total: 2,
        weekends: 1,
        holidays: 1,
        hours: 48,
        prefHonored: 1,
        prefTotal: 2,
        longestStreak: 1,
      },
      [CHLOE]: {
        total: 2,
        weekends: 1,
        holidays: 1,
        hours: 48,
        prefHonored: 0,
        prefTotal: 0,
        longestStreak: 1,
      },
    },
    holidays: {
      "2027-01-01": "New Year's Day",
      "2027-07-04": "Independence Day",
      "2027-12-25": "Christmas Day",
    },
    version: 1,
    createdAt: "2026-12-01T09:30:00.000Z",
    origin: "https://fillmark.ai",
    ...overrides,
  };
}
