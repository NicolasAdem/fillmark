import ICAL from "ical.js";
import { describe, expect, it } from "vitest";
import { buildIcs, escapeText, eventUid, foldLine, icsTimestamp, sequenceFor } from "./ics";
import { ANNA, BEN, CHLOE, sampleInput } from "./fixtures";

const mine = (memberId: string) => ({ scope: { kind: "member", memberId } }) as const;

/** Undo folding and split into content lines. */
function unfold(ics: string): string[] {
  return ics
    .replace(/\r\n[ \t]/g, "")
    .split("\r\n")
    .filter(Boolean);
}

function events(ics: string) {
  const root = new ICAL.Component(ICAL.parse(ics));
  return root.getAllSubcomponents("vevent").map((e) => ({
    uid: String(e.getFirstPropertyValue("uid")),
    sequence: Number(e.getFirstPropertyValue("sequence")),
    summary: String(e.getFirstPropertyValue("summary")),
    description: String(e.getFirstPropertyValue("description")),
    start: String(e.getFirstPropertyValue("dtstart")),
    end: String(e.getFirstPropertyValue("dtend")),
    startIsDate: (e.getFirstProperty("dtstart")?.type ?? "") === "date",
  }));
}

describe("iCalendar validity", () => {
  const ics = buildIcs(sampleInput(), mine(ANNA));

  it("is a well-formed VCALENDAR that a real parser accepts", () => {
    const root = new ICAL.Component(ICAL.parse(ics));
    expect(root.name).toBe("vcalendar");
    expect(root.getFirstPropertyValue("version")).toBe("2.0");
    expect(root.getFirstPropertyValue("prodid")).toContain("Fillmark");
    expect(events(ics)).toHaveLength(2);
  });

  it("uses CRLF everywhere and ends with one", () => {
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("keeps BEGIN/END balanced and every VEVENT complete", () => {
    const lines = unfold(ics);
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(
      lines.filter((l) => l === "END:VEVENT").length,
    );
    for (const required of [
      "UID:",
      "DTSTAMP:",
      "SEQUENCE:",
      "DTSTART;VALUE=DATE:",
      "DTEND;VALUE=DATE:",
      "SUMMARY:",
    ]) {
      expect(lines.filter((l) => l.startsWith(required)).length).toBe(2);
    }
  });

  it("emits all-day events: DATE values, end is the next day, no time zone", () => {
    const [first] = events(ics);
    expect(first?.startIsDate).toBe(true);
    expect(first?.start).toBe("2027-01-01");
    expect(first?.end).toBe("2027-01-02");
    expect(ics).not.toMatch(/TZID|VTIMEZONE|DTSTART:\d{8}T/);
  });

  it("crosses month and year ends correctly", () => {
    const out = buildIcs(sampleInput({ assignments: { "2027-12-31": [ANNA] } }), mine(ANNA));
    expect(events(out)[0]?.end).toBe("2028-01-01");
  });

  it("never exceeds 75 octets per physical line, even with multi-byte text", () => {
    const input = sampleInput({
      teamName: "Équipe de garde très longue — Hôpital Saint-Étienne, Service Psychiatrie 🌙",
    });
    const out = buildIcs(input, { scope: { kind: "team" } });
    for (const line of out.split("\r\n"))
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    // And unfolding gives back the whole title untouched.
    expect(
      unfold(out).some((l) => l.includes("Équipe de garde très longue — Hôpital Saint-Étienne")),
    ).toBe(true);
    expect(events(out).length).toBeGreaterThan(0);
  });

  it("is deterministic: same input, same bytes", () => {
    expect(buildIcs(sampleInput(), mine(ANNA))).toBe(buildIcs(sampleInput(), mine(ANNA)));
  });
});

describe("text escaping and folding", () => {
  it("escapes backslash, semicolon, comma and newlines", () => {
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\;c\\\\d\\ne");
  });

  it("does not split a code point when folding", () => {
    const line = "SUMMARY:" + "🌙".repeat(40);
    const parts = foldLine(line);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => !p.includes("�"))).toBe(true);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join("")).toBe(line);
  });

  it("formats timestamps in UTC", () => {
    expect(icsTimestamp("2026-12-01T09:30:00.000Z")).toBe("20261201T093000Z");
    expect(icsTimestamp("2026-12-01T10:30:00+01:00")).toBe("20261201T093000Z");
  });
});

describe("what the events say", () => {
  it('My shifts: "On call · Dream Team", with who else is on and a link back', () => {
    const [jan1, jan3] = events(buildIcs(sampleInput(), mine(ANNA)));
    expect(jan1?.summary).toBe("On call · Dream Team");
    expect(jan1?.description).toContain("only one on call");
    expect(jan3?.description).toContain("Also on call: Chloe");
    expect(jan3?.description).toContain(
      "https://fillmark.ai/t/11111111-2222-4333-8444-555555555555/schedule",
    );
    expect(jan1?.description).toContain("Public holiday: New Year's Day");
  });

  it('Whole team: "Anna on call", one event per person per day', () => {
    const list = events(buildIcs(sampleInput(), { scope: { kind: "team" } }));
    expect(list).toHaveLength(6); // 5 days, one of them with two people
    expect(list.map((e) => e.summary)).toContain("Anna on call");
    expect(list.find((e) => e.summary === "Ben on call")).toBeTruthy();
  });

  it("only includes the person's own shifts in My shifts", () => {
    const list = events(buildIcs(sampleInput(), mine(BEN)));
    expect(list.map((e) => e.start)).toEqual(["2027-01-02", "2027-07-04"]);
  });

  it("labels a snapshot and drops the refresh hints", () => {
    const out = buildIcs(sampleInput(), { ...mine(ANNA), snapshot: true });
    expect(out).toContain("snapshot");
    expect(out).not.toContain("REFRESH-INTERVAL");
    const feed = buildIcs(sampleInput(), mine(ANNA));
    expect(feed).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT1H");
    expect(feed).not.toContain("snapshot");
  });
});

describe("stable UIDs and SEQUENCE across versions", () => {
  const v1 = sampleInput({ version: 1 });
  const v2 = sampleInput({
    version: 2,
    createdAt: "2026-12-10T08:00:00.000Z",
    assignments: {
      // Jan 1 unchanged, Jan 2 removed from Ben, Jan 3 moved to Ben, a new shift for Anna.
      "2027-01-01": [ANNA],
      "2027-01-03": [BEN],
      "2027-02-14": [ANNA],
      "2027-07-04": [BEN],
      "2027-12-25": [CHLOE],
    },
  });

  it("builds the UID from team, date and member only", () => {
    expect(eventUid("T", "2027-01-01", "M")).toBe("T-2027-01-01-M@fillmark.ai");
    const a = events(buildIcs(v1, mine(ANNA)));
    const b = events(buildIcs(v2, mine(ANNA)));
    const uid = eventUid(v1.teamId, "2027-01-01", ANNA);
    expect(a.find((e) => e.uid === uid)).toBeTruthy();
    expect(b.find((e) => e.uid === uid)).toBeTruthy();
  });

  it("keeps the UID of an unchanged shift and raises its SEQUENCE", () => {
    const uid = eventUid(v1.teamId, "2027-07-04", BEN);
    const before = events(buildIcs(v1, mine(BEN))).find((e) => e.uid === uid);
    const after = events(buildIcs(v2, mine(BEN))).find((e) => e.uid === uid);
    expect(before?.sequence).toBe(0);
    expect(after?.sequence).toBe(1);
  });

  it("increments SEQUENCE with every schedule version", () => {
    expect([1, 2, 3, 10].map(sequenceFor)).toEqual([0, 1, 2, 9]);
    const seqs = [1, 2, 3].map(
      (version) => events(buildIcs(sampleInput({ version }), mine(ANNA)))[0]?.sequence,
    );
    expect(seqs).toEqual([0, 1, 2]);
  });

  it("drops removed shifts, so subscribers' calendars lose them", () => {
    const gone = eventUid(v1.teamId, "2027-01-02", BEN);
    expect(events(buildIcs(v1, mine(BEN))).map((e) => e.uid)).toContain(gone);
    expect(events(buildIcs(v2, mine(BEN))).map((e) => e.uid)).not.toContain(gone);
  });

  it("adds new shifts and moves reassigned ones to the new person", () => {
    const annaDates = events(buildIcs(v2, mine(ANNA))).map((e) => e.start);
    expect(annaDates).toEqual(["2027-01-01", "2027-02-14"]);
    const movedFromChloeAnna = eventUid(v1.teamId, "2027-01-03", ANNA);
    expect(events(buildIcs(v2, mine(ANNA))).map((e) => e.uid)).not.toContain(movedFromChloeAnna);
    expect(events(buildIcs(v2, mine(BEN))).map((e) => e.start)).toContain("2027-01-03");
  });

  it("never duplicates a UID inside one calendar", () => {
    const all = events(buildIcs(v1, { scope: { kind: "team" } })).map((e) => e.uid);
    expect(new Set(all).size).toBe(all.length);
    void CHLOE;
  });
});
