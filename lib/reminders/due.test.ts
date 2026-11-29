import { describe, expect, it } from "vitest";
import { DAY_MS, dueReminders, type DueMember, type DueTeam } from "./due";

const NOW = Date.parse("2027-03-10T07:15:00Z");
const ago = (days: number, hours = 0) =>
  new Date(NOW - days * DAY_MS - hours * 3600_000).toISOString();

const team = (over: Partial<DueTeam> = {}): DueTeam => ({
  id: "t1",
  name: "Dream Team",
  year: 2027,
  status: "collecting",
  deleted_at: null,
  ...over,
});
const member = (id: string, over: Partial<DueMember> = {}): DueMember => ({
  id,
  team_id: "t1",
  name: id.toUpperCase(),
  email: `${id}@example.com`,
  user_id: null,
  submitted_at: null,
  invited_at: ago(3, 1),
  ...over,
});

const run = (over: Partial<Parameters<typeof dueReminders>[0]> = {}) =>
  dueReminders({
    now: NOW,
    teams: [team()],
    members: [],
    drafts: [],
    reviews: [],
    sent: [],
    ...over,
  });

describe("homework reminders", () => {
  it("waits 3 days after the invite, then sends the first", () => {
    expect(run({ members: [member("a", { invited_at: ago(2, 23) })] })).toEqual([]);
    const due = run({ members: [member("a")] });
    expect(due.map((d) => [d.kind, d.member.id, d.n, d.cycle])).toEqual([
      ["homework", "a", 1, "t1"],
    ]);
  });

  it("skips people who are done, and teams that aren't collecting", () => {
    expect(run({ members: [member("a", { submitted_at: ago(1) })] })).toEqual([]);
    expect(run({ teams: [team({ status: "review" })], members: [member("a")] })).toEqual([]);
    expect(run({ teams: [team({ deleted_at: ago(1) })], members: [member("a")] })).toEqual([]);
    expect(run({ teams: [team({ year: 2026 })], members: [member("a")] })).toEqual([]);
  });

  it("sends the second on day 7, never a third", () => {
    const a = member("a", { invited_at: ago(7, 1) });
    const first = { member_id: "a", kind: "homework" as const, cycle: "t1", n: 1, sent_at: ago(4) };
    expect(run({ members: [a], sent: [first] }).map((d) => d.n)).toEqual([2]);
    const second = { ...first, n: 2, sent_at: ago(0, 2) };
    expect(run({ members: [a], sent: [first, second] })).toEqual([]);
  });

  it("never sends both at once after a missed week, and spaces them a day apart", () => {
    const late = member("a", { invited_at: ago(20) });
    expect(run({ members: [late] }).map((d) => d.n)).toEqual([1]);
    const justSent = {
      member_id: "a",
      kind: "homework" as const,
      cycle: "t1",
      n: 1,
      sent_at: ago(0, 3),
    };
    expect(run({ members: [late], sent: [justSent] })).toEqual([]);
  });
});

describe("review reminders", () => {
  const draft = { id: "s2", team_id: "t1", version: 2, created_at: ago(2, 1), reviewable: true };
  const inReview = [team({ status: "review" })];

  it("nudges everyone who hasn't decided, 2 days after the draft", () => {
    const due = run({
      teams: inReview,
      members: [member("a"), member("b"), member("c")],
      drafts: [draft],
      reviews: [
        { schedule_id: "s2", member_id: "b" },
        { schedule_id: "s2", member_id: null },
      ],
    });
    expect(due.map((d) => [d.kind, d.member.id, d.n, d.cycle, d.version])).toEqual([
      ["review", "a", 1, "s2", 2],
      ["review", "c", 1, "s2", 2],
    ]);
  });

  it("only for the newest draft, only when it is reviewable", () => {
    const old = { ...draft, id: "s1", version: 1, created_at: ago(9) };
    const due = run({ teams: inReview, members: [member("a")], drafts: [old, draft] });
    expect(due.map((d) => d.cycle)).toEqual(["s2"]);
    expect(
      run({ teams: inReview, members: [member("a")], drafts: [{ ...draft, reviewable: false }] }),
    ).toEqual([]);
  });

  it("second reminder on day 4, max 2", () => {
    const d4 = { ...draft, created_at: ago(4, 1) };
    const first = { member_id: "a", kind: "review" as const, cycle: "s2", n: 1, sent_at: ago(2) };
    expect(
      run({ teams: inReview, members: [member("a")], drafts: [d4], sent: [first] }).map((d) => d.n),
    ).toEqual([2]);
    expect(
      run({
        teams: inReview,
        members: [member("a")],
        drafts: [d4],
        sent: [first, { ...first, n: 2 }],
      }),
    ).toEqual([]);
  });
});
