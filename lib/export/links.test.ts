import { describe, expect, it } from "vitest";
import { feedUrl, googleSubscribeUrl, outlookSubscribeUrl, webcalUrl } from "./links";
import { toExportInput } from "./input";
import { sampleInput } from "./fixtures";
import { buildPrintHtml } from "./print";
import { dreamTeamRows } from "@/lib/fixtures/dream-team";
import type { ScheduleRow } from "@/lib/types";

describe("subscription links", () => {
  const http = feedUrl("https://fillmark.ai/", "tok", "mine");
  it("builds feed URLs for both variants", () => {
    expect(http).toBe("https://fillmark.ai/api/feed/tok.ics");
    expect(feedUrl("https://fillmark.ai", "tok", "team")).toBe(
      "https://fillmark.ai/api/feed/tok.ics?view=team",
    );
  });
  it("opens Apple with webcal://", () => {
    expect(webcalUrl(http)).toBe("webcal://fillmark.ai/api/feed/tok.ics");
  });
  it("opens Google and Outlook with the feed encoded", () => {
    expect(googleSubscribeUrl(http)).toBe(
      "https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Ffillmark.ai%2Fapi%2Ffeed%2Ftok.ics",
    );
    expect(outlookSubscribeUrl(http, "Fillmark · Dream Team")).toContain(
      "outlook.live.com/calendar/0/addfromweb?url=https%3A%2F%2Ffillmark.ai%2Fapi%2Ffeed%2Ftok.ics&name=Fillmark%20%C2%B7%20Dream%20Team",
    );
    expect(outlookSubscribeUrl(http, "x", true)).toContain("outlook.office.com");
  });
});

describe("only approved schedules are exported", () => {
  const { team, members } = dreamTeamRows();
  const input = sampleInput();
  const base: ScheduleRow = {
    id: "00000000-0000-4000-8000-00000000d3a0",
    team_id: team.id,
    version: 1,
    status: "approved",
    assignments: input.assignments,
    stats: {},
    fairness: [],
    conflicts: [],
    rules_snapshot: {
      rules: [],
      coverage: { weekday: 1, weekend: 1, holiday: 1 },
      holidays: [],
      solveStatus: "optimal",
      solveMs: 0,
    },
    created_at: "2026-12-01T09:00:00.000Z",
  };
  it("accepts approved", () => {
    expect(
      toExportInput({ team, members, holidays: [], schedule: base, origin: "x" }).version,
    ).toBe(1);
  });
  it.each(["draft", "rejected"] as const)("refuses %s", (status) => {
    expect(() =>
      toExportInput({ team, members, holidays: [], schedule: { ...base, status }, origin: "x" }),
    ).toThrow(/approved/);
  });
});

describe("print view", () => {
  const html = buildPrintHtml(sampleInput());
  it("is one landscape page with 12 months, initials, holidays and a legend", () => {
    expect(html).toContain("@page { size: landscape");
    expect(html.match(/<section class="month">/g)).toHaveLength(12);
    expect(html).toContain("print-color-adjust: exact");
    expect(html).toContain('class="day holiday');
    expect(html).toContain('<span class="who">A</span>');
    expect(html).toContain("Dream Team · 2027");
  });
  it("escapes team names", () => {
    expect(buildPrintHtml(sampleInput({ teamName: "<script>x</script>" }))).not.toContain(
      "<script>x",
    );
  });
});
