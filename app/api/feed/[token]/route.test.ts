import ICAL from "ical.js";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { getStore } from "@/lib/data/store";
import { DEMO_TEAM_ID, DREAM_TEAM_PEOPLE } from "@/lib/fixtures/dream-team";
import { GET } from "./route";

const anna = DREAM_TEAM_PEOPLE[0]!;
// The in-memory demo team needs no sign-in, so the whole flow runs without cookies.
const store = () => getStore(DEMO_TEAM_ID);

async function fetchFeed(token: string, query = "") {
  const req = new NextRequest(`http://localhost:3000/api/feed/${token}.ics${query}`);
  return GET(req, { params: Promise.resolve({ token: `${token}.ics` }) });
}

async function vevents(res: Response) {
  const root = new ICAL.Component(ICAL.parse(await res.text()));
  return root.getAllSubcomponents("vevent");
}

describe("GET /api/feed/[token]", () => {
  it("serves an iCalendar feed with calendar-friendly headers", async () => {
    const token = await store().rotateFeedToken(anna.id);
    const res = await fetchFeed(token);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("cache-control")).toMatch(/max-age=\d+/);
    expect(res.headers.get("etag")).toBeTruthy();
    expect((await vevents(res)).length).toBeGreaterThan(50);
  });

  it("answers If-None-Match with 304", async () => {
    const token = await store().rotateFeedToken(anna.id);
    const first = await fetchFeed(token);
    const req = new NextRequest(`http://localhost:3000/api/feed/${token}.ics`, {
      headers: { "if-none-match": first.headers.get("etag")! },
    });
    const second = await GET(req, { params: Promise.resolve({ token: `${token}.ics` }) });
    expect(second.status).toBe(304);
  });

  it("My shifts only has the member's shifts; ?view=team has everyone", async () => {
    const token = await store().rotateFeedToken(anna.id);
    const mine = await vevents(await fetchFeed(token));
    const team = await vevents(await fetchFeed(token, "?view=team"));
    expect(team.length).toBeGreaterThan(mine.length);
    expect(
      mine.every((e) => String(e.getFirstPropertyValue("summary")) === "On call · Dream Team"),
    ).toBe(true);
    expect(team.some((e) => String(e.getFirstPropertyValue("summary")) === "Ben on call")).toBe(
      true,
    );
  });

  it("404s a revoked token", async () => {
    const token = await store().rotateFeedToken(anna.id);
    expect((await fetchFeed(token)).status).toBe(200);
    await store().revokeFeed(anna.id);
    const res = await fetchFeed(token);
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).not.toContain("BEGIN:VCALENDAR");
  });

  it("404s the old token once a new one is made (rotation)", async () => {
    const oldToken = await store().rotateFeedToken(anna.id);
    const newToken = await store().rotateFeedToken(anna.id);
    expect((await fetchFeed(oldToken)).status).toBe(404);
    expect((await fetchFeed(newToken)).status).toBe(200);
  });

  it("404s unknown and malformed tokens without touching the database", async () => {
    expect((await fetchFeed("A".repeat(43))).status).toBe(404);
    expect((await fetchFeed("short")).status).toBe(404);
    expect((await fetchFeed("../../etc/passwd")).status).toBe(404);
  });

  it("only lets you make a link for yourself", async () => {
    const ben = DREAM_TEAM_PEOPLE[1]!;
    await expect(store().rotateFeedToken(ben.id)).rejects.toThrow("not_a_member");
  });

  it("stores only a hash of the token", async () => {
    const token = await store().rotateFeedToken(anna.id);
    const { hashToken } = await import("@/lib/tokens");
    const bundle = await store().resolveFeed(hashToken(token));
    expect(bundle?.memberId).toBe(anna.id);
    expect(await store().resolveFeed(token)).toBeNull(); // the raw token is not a key
  });
});
