/**
 * Plain, serialisable shapes the schedule views share (server pages build them, client
 * components render them). No React and no server-only imports, so tests can use them too.
 */
import type {
  Assignments,
  ISODate,
  ISOWeekday,
  PersonColor,
  ScheduleStatus,
  SolveStatus,
  UUID,
} from "@/lib/types";

export interface ViewPerson {
  id: UUID;
  name: string;
  color: PersonColor;
  /** Unique within the team (lib/brand `teamInitials`). */
  initials: string;
}

export type PrefMark = "PW" | "PN";

/** Everything the day-by-day views need, for one version of the schedule. */
export interface ScheduleModel {
  teamId: string;
  year: number;
  country: string;
  weekStart: ISOWeekday;
  people: ViewPerson[];
  /** The signed-in person (null when signed out in demo mode). */
  meId: UUID | null;
  assignments: Assignments;
  /** Public holidays frozen with the schedule: date -> name. */
  holidays: Record<ISODate, string>;
  /** Painted preferences (Available and Unavailable are not interesting here). */
  prefs: Record<UUID, Record<ISODate, PrefMark>>;
  /** Days a relaxed schedule had to break a hard rule on. */
  broken: ISODate[];
  /** Today in UTC (from the server, so server and client render the same HTML). */
  today: ISODate;
}

/** One row of the version switcher. */
export interface VersionInfo {
  id: string;
  version: number;
  status: ScheduleStatus;
  solveStatus: SolveStatus;
  /** Anyone can review it (optimal / feasible). */
  reviewable: boolean;
  createdAt: string;
}

/** Where each person stands on the current draft. `null` = hasn't answered yet. */
export interface ReviewStatusEntry {
  memberId: UUID;
  decision: "approve" | "changes" | null;
}
