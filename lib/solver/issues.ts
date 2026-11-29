/**
 * Conflict "issues": the shared, untranslated shape of every explanation the precheck and
 * the solver produce. An issue is a message code plus ICU values, and 1-3 fixes, each with
 * its own code, values and a machine-readable patch (ConflictPatch) the UI applies in one
 * click.
 *
 * Copy lives in messages/en.json under `solver.conflicts.<code>` and `solver.fixes.<code>`.
 * Values follow a convention so one renderer formats them anywhere (server or browser):
 *   - `date`, `start`, `end`, `*Date`:   ISODate -> "Dec 24"
 *   - `*List`:                            comma-separated ISODates -> "Dec 24, Dec 25 and 3 more"
 *   - `month`:                            1-12 -> "December"
 *   - `weekday`:                          ISO 1-7 -> "Tuesday"
 *   - `names`:                            "|"-separated names -> "Anna, Ben and Chloe"
 * Browser-safe: no HiGHS, no server-only imports.
 */
import { formatDate, formatList } from "@/lib/i18n/format";
import type { Conflict, ConflictFix, ConflictPatch, ISODate, UUID } from "@/lib/types";

export const CONFLICT_CODES = [
  "notEnoughPeople",
  "notEnoughPeopleMany",
  "nobodyAvailable",
  "capacityWindow",
  "capacityYear",
  "restExact",
  "restTooTight",
  "tooManyInARow",
  "backToBackWeekends",
  "fixedTooMany",
  "fixedApart",
  "fixedUnavailable",
  "fixedInARow",
  "fixedOverBand",
  "fixedClash",
  "pairApart",
  "bandClash",
  "unavailableNeeded",
  "restClash",
  "preferNotOverCap",
  "rulesClash",
] as const;
export type ConflictCode = (typeof CONFLICT_CODES)[number];

export const FIX_CODES = [
  "lowerCoverage",
  "lowerCoverageMany",
  "markAvailable",
  "markAvailableMany",
  "disableHoliday",
  "restAsPreference",
  "fewerRestDays",
  "allowMoreInARow",
  "backToBackAsPreference",
  "dropFixedDay",
  "dropPair",
  "widenBand",
  "bandAsPreference",
  "proportionalTargets",
  "raisePreferNotCap",
] as const;
export type FixCode = (typeof FIX_CODES)[number];

export type IssueValues = Record<string, string | number>;

export interface IssueFix {
  code: FixCode;
  values: IssueValues;
  patch: ConflictPatch;
}

export interface Issue {
  code: ConflictCode;
  /** error: the rules can't all hold. warning: they can, but something will be skipped. */
  severity: "error" | "warning";
  ruleId: string;
  dates: ISODate[];
  memberIds: UUID[];
  values: IssueValues;
  fixes: IssueFix[];
}

/** Minimal translator shape (next-intl's `t` for the `solver` namespace satisfies it). */
export type SolverT = (key: string, values?: Record<string, string | number>) => string;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });

export function monthName(month: number) {
  return MONTH.format(new Date(Date.UTC(2024, month - 1, 1)));
}
export function weekdayName(weekday: number) {
  return WEEKDAY.format(new Date(Date.UTC(2024, 0, weekday))); // 2024-01-01 is a Monday
}

export function formatDateList(dates: readonly ISODate[], t: SolverT, country?: string | null) {
  const shown = dates
    .slice(0, dates.length > 4 ? 3 : 4)
    .map((d) => formatDate(d, "short", country));
  if (dates.length > shown.length)
    shown.push(t("common.more", { count: dates.length - shown.length }));
  return formatList(shown, country);
}

export function formatValues(values: IssueValues, t: SolverT, country?: string | null) {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(values)) {
    if (typeof v === "string" && k.endsWith("List")) {
      out[k] = formatDateList(v ? v.split(",") : [], t, country);
    } else if (typeof v === "string" && ISO.test(v)) {
      out[k] = formatDate(v, "short", country);
    } else if (k === "month" && typeof v === "number") {
      out[k] = monthName(v);
    } else if (k === "weekday" && typeof v === "number") {
      out[k] = weekdayName(v);
    } else if (k === "label" && typeof v === "string" && /^F[123]$/.test(v)) {
      out[k] = t(`fairness.${v}`);
    } else if (k === "names" && typeof v === "string") {
      out[k] = formatList(v.split("|"), country);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function renderFix(fix: IssueFix, t: SolverT, country?: string | null): ConflictFix {
  return { label: t(`fixes.${fix.code}`, formatValues(fix.values, t, country)), patch: fix.patch };
}

/** Issue -> contract Conflict with plain-English copy. */
export function renderIssue(issue: Issue, t: SolverT, country?: string | null): Conflict {
  return {
    ruleId: issue.ruleId,
    dates: issue.dates,
    memberIds: issue.memberIds,
    message: t(`conflicts.${issue.code}`, formatValues(issue.values, t, country)),
    fixes: issue.fixes.slice(0, 3).map((f) => renderFix(f, t, country)),
  };
}

export const dateListValue = (dates: readonly ISODate[]) => dates.join(",");
