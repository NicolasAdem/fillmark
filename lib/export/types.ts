/**
 * What every exporter (ICS feed, Excel, CSV, print) consumes: plain data, no database, no
 * React. Build it once with `toExportInput` and hand it to any of them.
 */
import type { Assignments, ISODate, ISOWeekday, MemberStats, PersonColor } from "@/lib/types";

export interface ExportMember {
  id: string;
  name: string;
  color: PersonColor;
}

export interface ExportInput {
  teamId: string;
  teamName: string;
  year: number;
  /** ISO 3166-1 alpha-2, drives date formats and the first day of the week. */
  country: string;
  weekStart: ISOWeekday;
  members: ExportMember[];
  /** date -> member ids on that day. */
  assignments: Assignments;
  stats: Record<string, MemberStats>;
  /** Enabled public holidays: date -> name. */
  holidays: Record<ISODate, string>;
  /** Schedule version (1, 2, 3 …). Drives the ICS SEQUENCE. */
  version: number;
  /** When that version was generated (RFC 3339). Drives DTSTAMP, so output is deterministic. */
  createdAt: string;
  /** Absolute app origin without trailing slash, for links back into Fillmark. */
  origin: string;
}
