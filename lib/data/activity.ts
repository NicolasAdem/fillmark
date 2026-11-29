/**
 * Activity rows -> structured lines the UI turns into sentences ("Ben changed max days in a
 * row to 2"). Pure and i18n-free so it can be unit tested; copy lives in messages
 * (`rules.activity.*`).
 */
import type { ActivityRow, ISODate, Json, RuleTemplateId } from "@/lib/types";

export type ParamValue = string | number | boolean;

export type ActivityChange =
  | { type: "param"; templateId: RuleTemplateId; paramKey: string; value: ParamValue | null }
  | { type: "enabled"; templateId: RuleTemplateId; enabled: boolean }
  | { type: "hard"; templateId: RuleTemplateId; hard: boolean }
  | { type: "coverage"; kind: "weekday" | "weekend" | "holiday"; value: number }
  | { type: "override"; date: ISODate; required: number | null }
  | { type: "teamRenamed"; name: string }
  | { type: "holiday"; change: "on" | "off" | "added" | "removed"; date: ISODate; name: string }
  | {
      type: "member";
      change: "invited" | "joined" | "removed" | "submitted" | "unsubmitted";
      name: string;
    }
  | { type: "schedule"; version: number }
  | { type: "nudged"; name: string };

export interface ActivityLine {
  id: number;
  at: string;
  memberId: string | null;
  change: ActivityChange;
}

type Obj = Record<string, Json | undefined>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** {col: {from, to}} for columns whose value differs. Mirrors the database's jsonb_diff(). */
export function diffRecords(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  exclude: string[] = [],
): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of Object.keys(after)) {
    if (exclude.includes(key)) continue;
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      out[key] = { from: before[key], to: after[key] };
    }
  }
  return out;
}

const COVERAGE_KEYS = {
  coverage_weekday: "weekday",
  coverage_weekend: "weekend",
  coverage_holiday: "holiday",
} as const;

function paramValue(v: Json | undefined): ParamValue | null {
  return typeof v === "number" || typeof v === "string" || typeof v === "boolean" ? v : null;
}

/**
 * Break one activity row into human-meaningful changes. Rows that aren't worth a line
 * (seeding a new team's rules, token plumbing) return [].
 * `holidayNames` resolves a date to its name for holiday toggles (the row only has the date).
 * `seedUntil` hides the "added" rows written while a team was being created.
 */
export function describeActivity(
  row: ActivityRow,
  opts: { holidayNames?: ReadonlyMap<ISODate, string>; seedUntil?: number } = {},
): ActivityChange[] {
  const d = row.details as Obj;
  const changed = isObj(d.changed) ? d.changed : {};
  const created = Date.parse(row.created_at);

  switch (row.action) {
    case "rule.updated": {
      const templateId = d.key as RuleTemplateId;
      const out: ActivityChange[] = [];
      const params = changed.params;
      if (isObj(params) && isObj(params.to)) {
        const before = isObj(params.from) ? params.from : {};
        for (const [paramKey, value] of Object.entries(params.to)) {
          if (JSON.stringify(before[paramKey]) !== JSON.stringify(value)) {
            out.push({ type: "param", templateId, paramKey, value: paramValue(value) });
          }
        }
      }
      if (isObj(changed.enabled)) {
        out.push({ type: "enabled", templateId, enabled: changed.enabled.to === true });
      }
      if (isObj(changed.hard)) {
        out.push({ type: "hard", templateId, hard: changed.hard.to === true });
      }
      return out;
    }
    case "team.updated": {
      const out: ActivityChange[] = [];
      for (const [col, kind] of Object.entries(COVERAGE_KEYS)) {
        const c = changed[col];
        if (isObj(c) && typeof c.to === "number") out.push({ type: "coverage", kind, value: c.to });
      }
      const name = changed.name;
      if (isObj(name) && typeof name.to === "string") {
        out.push({ type: "teamRenamed", name: name.to });
      }
      return out;
    }
    case "holiday.updated": {
      const date = String(d.key ?? "");
      const e = changed.enabled;
      if (!isObj(e)) return [];
      const name = opts.holidayNames?.get(date) ?? date;
      return [{ type: "holiday", change: e.to === true ? "on" : "off", date, name }];
    }
    case "holiday.added":
    case "holiday.removed": {
      if (row.action === "holiday.added" && opts.seedUntil && created <= opts.seedUntil) return [];
      const r = isObj(d.row) ? d.row : {};
      return [
        {
          type: "holiday",
          change: row.action === "holiday.added" ? "added" : "removed",
          date: String(r.date ?? ""),
          name: String(r.name ?? ""),
        },
      ];
    }
    case "coverage.added":
    case "coverage.updated":
    case "coverage.removed": {
      const r = isObj(d.row) ? d.row : {};
      const date = String(d.key ?? r.date ?? "");
      if (row.action === "coverage.removed") return [{ type: "override", date, required: null }];
      const to =
        row.action === "coverage.added"
          ? r.required
          : isObj(changed.required)
            ? changed.required.to
            : undefined;
      return typeof to === "number" ? [{ type: "override", date, required: to }] : [];
    }
    case "member.invited":
    case "member.joined":
    case "member.removed":
    case "member.submitted":
    case "member.unsubmitted": {
      const change = row.action.slice("member.".length) as Extract<
        ActivityChange,
        { type: "member" }
      >["change"];
      return [{ type: "member", change, name: typeof d.name === "string" ? d.name : "" }];
    }
    case "member.nudged":
      return [{ type: "nudged", name: typeof d.name === "string" ? d.name : "" }];
    case "schedule.generated":
      return [{ type: "schedule", version: Number(d.version ?? 0) }];
    default:
      return [];
  }
}

/** Flatten rows into lines, newest first. */
export function activityLines(
  rows: ActivityRow[],
  opts: Parameters<typeof describeActivity>[1] = {},
  only?: ReadonlyArray<ActivityChange["type"]>,
): ActivityLine[] {
  return rows
    .flatMap((row) =>
      describeActivity(row, opts)
        .filter((c) => !only || only.includes(c.type))
        .map((change) => ({ id: row.id, at: row.created_at, memberId: row.member_id, change })),
    )
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id);
}
