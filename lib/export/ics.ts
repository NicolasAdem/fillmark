/**
 * iCalendar (RFC 5545) generation for the subscription feed and the one-off snapshot.
 *
 * Rules this file keeps:
 *   - All-day events (VALUE=DATE): no time zone, so a day never drifts.
 *   - UID is stable per (team, date, member). SEQUENCE is the schedule version minus one, so a
 *     re-approved version updates events in place instead of duplicating them.
 *   - Every call emits the full year; a shift that is gone from the schedule is simply absent,
 *     which is how calendar clients know to remove it.
 *   - CRLF line endings, text escaped, lines folded at 75 octets without splitting a character.
 *   - Pure: same input, same bytes (DTSTAMP comes from the schedule, not the clock).
 */
import { addDays } from "@/lib/dates";
import { formatList } from "@/lib/i18n/format";
import { getTranslator } from "@/lib/i18n/translator";
import { PERSON_PALETTE } from "@/lib/brand";
import type { ExportInput } from "./types";

export type IcsScope = { kind: "member"; memberId: string } | { kind: "team" };

export interface IcsOptions {
  scope: IcsScope;
  /** A one-off download: labelled as a snapshot and carries no refresh hints. */
  snapshot?: boolean;
}

const CRLF = "\r\n";
const MAX_OCTETS = 75;

/** RFC 5545 §3.3.11 TEXT escaping. */
export function escapeText(value: string): string {
  return value
    .replace(/\r\n|\r|\n/g, "\n")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

/** Fold one content line at 75 octets (UTF-8), never inside a code point. */
export function foldLine(line: string): string[] {
  if (Buffer.byteLength(line, "utf8") <= MAX_OCTETS) return [line];
  const out: string[] = [];
  let current = "";
  let size = 0;
  // Continuation lines start with one space, which counts toward the 75.
  let limit = MAX_OCTETS;
  for (const ch of line) {
    const n = Buffer.byteLength(ch, "utf8");
    if (size + n > limit) {
      out.push(out.length === 0 ? current : ` ${current}`);
      current = "";
      size = 0;
      limit = MAX_OCTETS - 1;
    }
    current += ch;
    size += n;
  }
  if (current) out.push(out.length === 0 ? current : ` ${current}`);
  return out;
}

/** 2027-03-05 -> 20270305 */
export function icsDate(date: string): string {
  return date.replace(/-/g, "");
}

/** RFC 3339 timestamp -> 20270305T081500Z */
export function icsTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Bad timestamp: ${iso}`);
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

export function eventUid(teamId: string, date: string, memberId: string): string {
  return `${teamId}-${date}-${memberId}@fillmark.ai`;
}

/** SEQUENCE for a schedule version: version 1 is 0, version 2 is 1 … */
export function sequenceFor(version: number): number {
  return Math.max(0, Math.trunc(version) - 1);
}

export function calendarName(input: ExportInput, opts: IcsOptions): string {
  const t = getTranslator("export.ics");
  if (opts.snapshot) return t("calNameSnapshot", { team: input.teamName });
  return opts.scope.kind === "team"
    ? t("calNameTeam", { team: input.teamName })
    : t("calName", { team: input.teamName });
}

export function buildIcs(input: ExportInput, opts: IcsOptions): string {
  const t = getTranslator("export.ics");
  const byId = new Map(input.members.map((m) => [m.id, m]));
  const stamp = icsTimestamp(input.createdAt);
  const sequence = sequenceFor(input.version);
  const link = `${input.origin}/t/${input.teamId}/schedule`;
  const name = calendarName(input, opts);

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Fillmark//Schedule//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(name)}`,
    `NAME:${escapeText(name)}`,
  ];
  if (opts.snapshot) {
    lines.push(`X-WR-CALDESC:${escapeText(t("snapshotNote"))}`);
  } else {
    lines.push(
      `X-WR-CALDESC:${escapeText(t("calDescription", { team: input.teamName, year: input.year }))}`,
      // Hints; Apple honours them, Google ignores them and polls on its own schedule.
      "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
      "X-PUBLISHED-TTL:PT1H",
    );
  }
  if (opts.scope.kind === "member") {
    const me = byId.get(opts.scope.memberId);
    if (me) lines.push(`X-APPLE-CALENDAR-COLOR:${PERSON_PALETTE[me.color].fill.toUpperCase()}`);
  }

  const dates = Object.keys(input.assignments).sort();
  for (const date of dates) {
    const ids = input.assignments[date] ?? [];
    for (const id of ids) {
      if (opts.scope.kind === "member" && id !== opts.scope.memberId) continue;
      const person = byId.get(id);
      if (!person) continue;
      const others = ids
        .filter((o) => o !== id)
        .map((o) => byId.get(o)?.name)
        .filter((n): n is string => !!n);

      const summary =
        opts.scope.kind === "team"
          ? t("summaryTeam", { name: person.name })
          : t("summaryMine", { team: input.teamName });

      const parts: string[] = [];
      if (opts.scope.kind === "team") {
        const everyone = ids.map((o) => byId.get(o)?.name).filter((n): n is string => !!n);
        parts.push(t("descOnCall", { names: formatList(everyone, input.country) }));
      } else if (others.length === 0) {
        parts.push(t("descAlone"));
      } else {
        parts.push(t("descOthers", { names: formatList(others, input.country) }));
      }
      const holiday = input.holidays[date];
      if (holiday) parts.push(t("descHoliday", { holiday }));
      parts.push(t("descLink", { url: link }));
      if (opts.snapshot) parts.push(t("descSnapshot"));

      lines.push(
        "BEGIN:VEVENT",
        `UID:${eventUid(input.teamId, date, id)}`,
        `DTSTAMP:${stamp}`,
        `LAST-MODIFIED:${stamp}`,
        `SEQUENCE:${sequence}`,
        `DTSTART;VALUE=DATE:${icsDate(date)}`,
        `DTEND;VALUE=DATE:${icsDate(addDays(date, 1))}`,
        `SUMMARY:${escapeText(summary)}`,
        `DESCRIPTION:${escapeText(parts.join("\n"))}`,
        `URL:${link}`,
        "STATUS:CONFIRMED",
        // On call is a duty, not a meeting: don't make people look busy to colleagues.
        "TRANSP:TRANSPARENT",
        "END:VEVENT",
      );
    }
  }
  lines.push("END:VCALENDAR");

  return lines.flatMap(foldLine).join(CRLF) + CRLF;
}
