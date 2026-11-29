/**
 * The "Dream Team" sample: 3 psychiatrists, 2027, US holidays, realistic availability.
 * Deterministic (seeded PRNG) so tests, the seed script and demo mode all agree.
 *
 * Invariants (unit-tested):
 *   - each person has exactly two vacations, and vacations never overlap
 *   - at most one person is Unavailable on any day (so a 1-per-day rota is always possible)
 *   - at most 6 "prefer not" days per person per month (A3 default)
 */
import { dateRange, datesOfYear, isoWeekday, monthOf } from "@/lib/dates";
import { defaultRuleInstances } from "@/lib/rules/registry";
import type {
  AvailabilityRow,
  AvailabilityState,
  ISODate,
  ISOWeekday,
  MemberRow,
  PersonColor,
  RuleInstanceRow,
  TeamRow,
} from "@/lib/types";

export const DEMO_TEAM_ID = "demo";
export const DREAM_TEAM_YEAR = 2027;

interface Person {
  key: "anna" | "ben" | "chloe";
  id: string;
  name: string;
  email: string;
  color: PersonColor;
  vacations: Array<[ISODate, ISODate]>;
  oneOffs: ISODate[];
  /** Weekday habits: probability of a PW / PN mark on that ISO weekday. */
  prefer: Partial<Record<ISOWeekday, number>>;
  preferNot: Partial<Record<ISOWeekday, number>>;
}

export const DREAM_TEAM_PEOPLE: Person[] = [
  {
    key: "anna",
    id: "a0000000-0000-4000-8000-000000000001",
    name: "Anna",
    email: "anna@example.com",
    color: "indigo",
    vacations: [
      ["2027-03-22", "2027-04-02"], // spring break in Lisbon
      ["2027-08-09", "2027-08-20"], // August by the lake
    ],
    oneOffs: ["2027-10-14", "2027-10-15"], // APA regional meeting
    prefer: { 2: 0.3 }, // Tuesdays are quiet at home
    preferNot: { 5: 0.35 }, // Friday is date night
  },
  {
    key: "ben",
    id: "a0000000-0000-4000-8000-000000000002",
    name: "Ben",
    email: "ben@example.com",
    color: "teal",
    vacations: [
      ["2027-06-14", "2027-06-25"], // parental week + family visit
      ["2027-12-20", "2027-12-31"], // home for the holidays
    ],
    oneOffs: ["2027-05-06"], // school play, front row
    prefer: { 6: 0.25, 7: 0.25 }, // banking weekends before summer
    preferNot: { 1: 0.3 }, // Monday is clinic-heavy
  },
  {
    key: "chloe",
    id: "a0000000-0000-4000-8000-000000000003",
    name: "Chloe",
    email: "chloe@example.com",
    color: "rose",
    vacations: [
      ["2027-02-08", "2027-02-12"], // ski week
      ["2027-07-12", "2027-07-30"], // three weeks in Japan
    ],
    oneOffs: ["2027-11-18"], // board exam proctoring
    prefer: { 3: 0.25 }, // Wednesdays work well
    preferNot: { 7: 0.4 }, // Sunday lunch with family
  },
];

/** mulberry32: tiny deterministic PRNG. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_PN_PER_MONTH = 6;

/** person key -> date -> state (Available days are absent). */
export function dreamTeamAvailability(
  year = DREAM_TEAM_YEAR,
  seed = 2027,
): Record<Person["key"], Record<ISODate, AvailabilityState>> {
  const rand = prng(seed);
  const out = { anna: {}, ben: {}, chloe: {} } as Record<
    Person["key"],
    Record<ISODate, AvailabilityState>
  >;
  const unavailableOn = new Map<ISODate, Person["key"]>();

  for (const p of DREAM_TEAM_PEOPLE) {
    const days = [...p.vacations.flatMap(([a, b]) => dateRange(a, b)), ...p.oneOffs];
    for (const d of days) {
      if (!d.startsWith(`${year}-`)) continue;
      if (unavailableOn.has(d)) continue; // keep the "one away at a time" invariant
      out[p.key][d] = "U";
      unavailableOn.set(d, p.key);
    }
  }

  for (const p of DREAM_TEAM_PEOPLE) {
    const pnPerMonth = new Map<number, number>();
    for (const d of datesOfYear(year)) {
      if (out[p.key][d]) continue;
      const wd = isoWeekday(d);
      const r = rand();
      if (r < (p.preferNot[wd] ?? 0)) {
        const m = monthOf(d);
        if ((pnPerMonth.get(m) ?? 0) >= MAX_PN_PER_MONTH) continue;
        pnPerMonth.set(m, (pnPerMonth.get(m) ?? 0) + 1);
        out[p.key][d] = "PN";
      } else if (r > 1 - (p.prefer[wd] ?? 0)) {
        out[p.key][d] = "PW";
      }
    }
  }
  return out;
}

/** In-memory rows for demo mode (no database). Same shapes as Supabase returns. */
export function dreamTeamRows() {
  const team: TeamRow = {
    id: DEMO_TEAM_ID,
    name: "Dream Team",
    year: DREAM_TEAM_YEAR,
    country: "US",
    region: null,
    week_start: 7,
    coverage_weekday: 1,
    coverage_weekend: 1,
    coverage_holiday: 1,
    status: "collecting",
    created_by: null,
    created_at: "2026-11-15T12:00:00Z",
    deleted_at: null,
    deleted_by: null,
    previous_team_id: null,
    history: {},
  };
  const members: MemberRow[] = DREAM_TEAM_PEOPLE.map((p, i) => ({
    id: p.id,
    team_id: DEMO_TEAM_ID,
    user_id: null,
    name: p.name,
    email: p.email,
    color: p.color,
    submitted_at: i < 2 ? "2026-11-20T09:30:00Z" : null,
    joined_at: "2026-11-15T12:00:00Z",
    invite_token_hash: null,
    invited_at: "2026-11-15T12:00:00Z",
  }));
  const marks = dreamTeamAvailability();
  const availability: AvailabilityRow[] = DREAM_TEAM_PEOPLE.flatMap((p) =>
    Object.entries(marks[p.key]).map(([date, state]) => ({ member_id: p.id, date, state })),
  );
  const rules: RuleInstanceRow[] = defaultRuleInstances().map((r) => ({
    ...r,
    id: `demo-${r.template_id}`,
    team_id: DEMO_TEAM_ID,
  }));
  return { team, members, availability, rules };
}
