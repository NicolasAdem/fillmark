import { describe, expect, it } from "vitest";
import type { ReviewRow } from "@/lib/types";
import {
  buildTimeline,
  celebrationSummary,
  joinNames,
  parseReviewInput,
  reviewNudgeState,
  statusAfterReview,
  tallyReviews,
} from "./review";

const members = [
  { id: "a", name: "Anna" },
  { id: "b", name: "Ben" },
  { id: "c", name: "Chloe" },
];

const review = (
  member_id: string,
  decision: ReviewRow["decision"],
  extra: Partial<ReviewRow> = {},
): ReviewRow => ({
  id: 1,
  schedule_id: "s1",
  member_id,
  decision,
  reason_category: decision === "changes" ? "availability" : null,
  comment: decision === "changes" ? "I'm away 14-18 March." : null,
  created_at: "2027-01-01T10:00:00Z",
  ...extra,
});

describe("parseReviewInput", () => {
  it("accepts an approval with nothing else", () => {
    expect(parseReviewInput({ decision: "approve" })).toEqual({
      ok: true,
      value: { decision: "approve" },
    });
  });
  it("requires a reason and at least 10 characters for changes", () => {
    expect(parseReviewInput({ decision: "changes", comment: "long enough here" })).toEqual({
      ok: false,
      error: "reason_missing",
    });
    expect(
      parseReviewInput({ decision: "changes", reason: "fairness", comment: "too short" }),
    ).toEqual({
      ok: false,
      error: "comment_too_short",
    });
    // Whitespace doesn't count towards the 10.
    expect(
      parseReviewInput({ decision: "changes", reason: "fairness", comment: "   123456789   " }),
    ).toEqual({ ok: false, error: "comment_too_short" });
  });
  it("trims the comment and rejects unknown reasons and garbage", () => {
    expect(
      parseReviewInput({ decision: "changes", reason: "other", comment: "  ten chars!!  " }),
    ).toEqual({
      ok: true,
      value: { decision: "changes", reason: "other", comment: "ten chars!!" },
    });
    expect(
      parseReviewInput({ decision: "changes", reason: "bogus", comment: "x".repeat(20) }).ok,
    ).toBe(false);
    expect(parseReviewInput(null).ok).toBe(false);
    expect(parseReviewInput({ decision: "maybe" }).ok).toBe(false);
    expect(
      parseReviewInput({ decision: "changes", reason: "other", comment: "x".repeat(2001) }),
    ).toEqual({ ok: false, error: "comment_too_long" });
  });
});

describe("tallyReviews / statusAfterReview", () => {
  it("is pending until every member approved", () => {
    const tally = tallyReviews(members, [review("a", "approve"), review("b", "approve")]);
    expect(tally).toMatchObject({ approved: 2, total: 3, pending: ["c"], unanimous: false });
    expect(
      statusAfterReview("draft", members, [review("a", "approve"), review("b", "approve")]),
    ).toBe("draft");
  });
  it("approves on unanimity", () => {
    const all = members.map((m) => review(m.id, "approve"));
    expect(tallyReviews(members, all).unanimous).toBe(true);
    expect(statusAfterReview("draft", members, all)).toBe("approved");
  });
  it("one request for changes rejects, whatever the others said", () => {
    const rs = [review("a", "approve"), review("b", "changes"), review("c", "approve")];
    expect(statusAfterReview("draft", members, rs)).toBe("rejected");
    expect(tallyReviews(members, rs).changes.map((r) => r.member_id)).toEqual(["b"]);
  });
  it("ignores reviews from people who left, and never reopens a closed schedule", () => {
    const rs = [review("zed", "approve"), review("a", "approve")];
    expect(tallyReviews(members, rs).approved).toBe(1);
    expect(
      statusAfterReview(
        "rejected",
        members,
        members.map((m) => review(m.id, "approve")),
      ),
    ).toBe("rejected");
  });
});

describe("buildTimeline", () => {
  it("shows v2 draft waiting on people above v1 rejected by Ben with the reason", () => {
    const schedules = [
      { id: "s1", version: 1, status: "rejected" as const, created_at: "2027-01-01T00:00:00Z" },
      { id: "s2", version: 2, status: "draft" as const, created_at: "2027-01-02T00:00:00Z" },
    ];
    const reviews = [
      review("b", "changes", { comment: "Fix my March." }),
      review("a", "approve", { schedule_id: "s2" }),
    ];
    const items = buildTimeline(schedules, reviews, members);
    expect(items.map((i) => i.version)).toEqual([2, 1]);
    expect(items[0]).toMatchObject({
      status: "draft",
      waitingOn: ["Ben", "Chloe"],
      rejection: null,
    });
    expect(items[1]?.rejection).toEqual({
      memberId: "b",
      name: "Ben",
      reason: "availability",
      comment: "Fix my March.",
    });
  });
});

describe("celebrationSummary", () => {
  const people = members.map((m) => ({ ...m, color: "indigo" as const }));
  const stat = (total: number, holidays: number) => ({
    total,
    weekends: 0,
    holidays,
    hours: 0,
    prefHonored: 0,
    prefTotal: 0,
    longestStreak: 1,
  });
  it("says when everyone got the same number of holidays", () => {
    const s = celebrationSummary(people, { a: stat(122, 4), b: stat(121, 4), c: stat(122, 4) });
    expect(s.people.map((p) => `${p.name}:${p.total}`)).toEqual([
      "Anna:122",
      "Ben:121",
      "Chloe:122",
    ]);
    expect(s.equalHolidays).toBe(4);
  });
  it("reports the split when holidays differ", () => {
    const s = celebrationSummary(people, { a: stat(1, 4), b: stat(1, 3), c: stat(1, 4) });
    expect(s.equalHolidays).toBeNull();
    expect(s.holidays).toEqual([
      { name: "Anna", count: 4 },
      { name: "Ben", count: 3 },
      { name: "Chloe", count: 4 },
    ]);
  });
});

describe("reviewNudgeState", () => {
  it("applies the 24 h cooldown per person, newest nudge first", () => {
    const now = Date.parse("2027-01-02T12:00:00Z");
    const rows = [
      { action: "review.nudged", created_at: "2027-01-02T06:00:00Z", details: { member_id: "b" } },
      { action: "review.nudged", created_at: "2027-01-01T06:00:00Z", details: { member_id: "c" } },
      { action: "member.nudged", created_at: "2027-01-02T11:00:00Z", details: { member_id: "a" } },
    ];
    const { nextAt } = reviewNudgeState(rows, now);
    expect(nextAt.b).toBe(Date.parse("2027-01-03T06:00:00Z"));
    expect(nextAt.c).toBeUndefined();
    expect(nextAt.a).toBeUndefined();
  });
});

describe("joinNames", () => {
  it("reads like a sentence", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["Ben"])).toBe("Ben");
    expect(joinNames(["Ben", "Chloe"])).toBe("Ben and Chloe");
    expect(joinNames(["Ben", "Chloe", "Dana"])).toBe("Ben, Chloe and Dana");
  });
});
