/**
 * Rule templates, v1. The single source of truth for which rules exist, their params,
 * defaults and limits. Used by the create-team wizard, the rules page, the solver and the
 * contract validator tests.
 *
 * User-facing copy lives in messages/en.json under `rules.templates.<id>`:
 *   name, description, and `params.<key>` (label) for every param.
 * `messageKey(id)` returns that namespace. A unit test fails if any key is missing.
 *
 * A2 and A3 are separate templates (separate catalogue ids and weights) that the UI shows
 * together as one "Preferences" card: they share `group: "preferences"`.
 */
import {
  LIMITS,
  RULE_TEMPLATE_IDS,
  type RuleParams,
  type RuleParamsMap,
  type RuleTemplateId,
} from "@/lib/types";

/** lucide-react icon names (PascalCase). Rendered via components/ui/rule-icon.tsx. */
export type RuleIconName =
  | "Users"
  | "Scale"
  | "Armchair"
  | "PartyPopper"
  | "Repeat2"
  | "BedDouble"
  | "CalendarOff"
  | "Pin"
  | "Split"
  | "Heart"
  | "Feather"
  | "History";

export type ParamUnit = "people" | "days" | "weekendDays" | "holidays" | "points" | "daysPerMonth";

export type ParamSpec =
  | {
      type: "integer";
      default: number;
      min: number;
      max: number;
      step?: number;
      unit: ParamUnit;
    }
  | { type: "number"; default: number; min: number; max: number; step: number; unit: ParamUnit }
  | { type: "boolean"; default: boolean }
  /** List of { memberId, weekday } (W4). Edited with a person + weekday picker. */
  | { type: "fixedDays"; default: []; maxItems: number }
  /** List of [memberId, memberId] (P1). Edited with a two-person picker. */
  | { type: "memberPairs"; default: []; maxItems: number };

/**
 * How hard/soft works for a template:
 * - "hard": a hard constraint. Can't be made soft in the UI.
 * - "soft": an objective term ("ideally"). Can't be made hard.
 * - "band+soft": the band is hard when `hard` is true; the solver also minimises spread
 *   inside the band as a soft objective. The UI offers a Strict / Ideally switch.
 * - "either" (v1.1): a constraint when `hard` is true, an objective term when false
 *   (S2, S5). `defaultHard` says which; the UI offers a Strict / Ideally switch.
 */
export type Hardness = "hard" | "soft" | "band+soft" | "either";

/** Can people choose Strict (hard) or Ideally (soft) for this template? */
export function canChooseHardness(template: Pick<RuleTemplate, "hardness">): boolean {
  return template.hardness === "band+soft" || template.hardness === "either";
}

export type RuleCategory =
  "coverage" | "fairness" | "rest" | "people" | "preferences" | "stability";

export interface RuleTemplate<T extends RuleTemplateId = RuleTemplateId> {
  id: T;
  category: RuleCategory;
  /** Templates sharing a group render as one card (A2 + A3). */
  group?: string;
  icon: RuleIconName;
  hardness: Hardness;
  /** Default value of rule_instances.hard. */
  defaultHard: boolean;
  /** Default value of rule_instances.enabled. */
  defaultEnabled: boolean;
  /** Cannot be switched off (A2/A3: preferences are always respected). */
  alwaysOn: boolean;
  /** Param specs. Precise keys for a known template; a plain record when iterating all templates. */
  params: RuleTemplateId extends T
    ? Record<string, ParamSpec>
    : { [K in keyof RuleParamsMap[T]]-?: ParamSpec };
}

const maxPairs = (LIMITS.maxMembers * (LIMITS.maxMembers - 1)) / 2;

export const RULE_TEMPLATES: { [T in RuleTemplateId]: RuleTemplate<T> } = {
  // People needed per day
  C1: {
    id: "C1",
    category: "coverage",
    icon: "Users",
    hardness: "hard",
    defaultHard: true,
    defaultEnabled: true,
    alwaysOn: true,
    params: {
      weekday: { type: "integer", default: 1, min: 0, max: LIMITS.maxCoverage, unit: "people" },
      weekend: { type: "integer", default: 1, min: 0, max: LIMITS.maxCoverage, unit: "people" },
      holiday: { type: "integer", default: 1, min: 0, max: LIMITS.maxCoverage, unit: "people" },
    },
  },
  // Equal total days
  F1: {
    id: "F1",
    category: "fairness",
    icon: "Scale",
    hardness: "band+soft",
    defaultHard: true,
    defaultEnabled: true,
    alwaysOn: false,
    params: {
      band: { type: "integer", default: 1, min: 0, max: 30, unit: "days" },
      proportional: { type: "boolean", default: true },
    },
  },
  // Equal weekends
  F2: {
    id: "F2",
    category: "fairness",
    icon: "Armchair",
    hardness: "band+soft",
    defaultHard: true,
    defaultEnabled: true,
    alwaysOn: false,
    params: {
      band: { type: "integer", default: 1, min: 0, max: 20, unit: "weekendDays" },
    },
  },
  // Equal public holidays
  F3: {
    id: "F3",
    category: "fairness",
    icon: "PartyPopper",
    hardness: "band+soft",
    defaultHard: true,
    defaultEnabled: true,
    alwaysOn: false,
    params: {
      band: { type: "integer", default: 1, min: 0, max: 10, unit: "holidays" },
    },
  },
  // Max days in a row
  S1: {
    id: "S1",
    category: "rest",
    icon: "Repeat2",
    hardness: "hard",
    defaultHard: true,
    defaultEnabled: true,
    alwaysOn: false,
    params: {
      maxInARow: { type: "integer", default: 1, min: 1, max: 14, unit: "days" },
    },
  },
  // Rest days after a shift
  S2: {
    id: "S2",
    category: "rest",
    icon: "BedDouble",
    hardness: "either",
    defaultHard: false,
    defaultEnabled: true,
    alwaysOn: false,
    params: {
      restDays: { type: "integer", default: 1, min: 0, max: 6, unit: "days" },
    },
  },
  // No back-to-back weekends
  S5: {
    id: "S5",
    category: "rest",
    icon: "CalendarOff",
    hardness: "either",
    defaultHard: false,
    defaultEnabled: true,
    alwaysOn: false,
    params: {},
  },
  // Fixed day for a person
  W4: {
    id: "W4",
    category: "people",
    icon: "Pin",
    hardness: "hard",
    defaultHard: true,
    defaultEnabled: true,
    alwaysOn: false,
    params: {
      fixedDays: { type: "fixedDays", default: [], maxItems: LIMITS.maxMembers * 7 },
    },
  },
  // Never on the same day
  P1: {
    id: "P1",
    category: "people",
    icon: "Split",
    hardness: "hard",
    defaultHard: true,
    defaultEnabled: true,
    alwaysOn: false,
    params: {
      pairs: { type: "memberPairs", default: [], maxItems: maxPairs },
    },
  },
  // Prefer to work
  A2: {
    id: "A2",
    category: "preferences",
    group: "preferences",
    icon: "Heart",
    hardness: "soft",
    defaultHard: false,
    defaultEnabled: true,
    alwaysOn: true,
    params: {
      weight: { type: "number", default: 2, min: 0, max: 10, step: 0.5, unit: "points" },
    },
  },
  // Prefer not to work
  A3: {
    id: "A3",
    category: "preferences",
    group: "preferences",
    icon: "Feather",
    hardness: "soft",
    defaultHard: false,
    defaultEnabled: true,
    alwaysOn: true,
    params: {
      weight: { type: "number", default: 3, min: 0, max: 10, step: 0.5, unit: "points" },
      maxPerMonth: { type: "integer", default: 6, min: 0, max: 31, unit: "daysPerMonth" },
    },
  },
  // Keep the previous version
  ST1: {
    id: "ST1",
    category: "stability",
    icon: "History",
    hardness: "soft",
    defaultHard: false,
    defaultEnabled: true,
    alwaysOn: false,
    params: {
      lockPast: { type: "boolean", default: true },
    },
  },
};

/** Templates in display order. */
export const RULE_TEMPLATE_LIST: RuleTemplate[] = RULE_TEMPLATE_IDS.map(
  (id) => RULE_TEMPLATES[id] as unknown as RuleTemplate,
);

export function getTemplate<T extends RuleTemplateId>(id: T): RuleTemplate<T> {
  return RULE_TEMPLATES[id];
}

export function isRuleTemplateId(id: string): id is RuleTemplateId {
  return (RULE_TEMPLATE_IDS as readonly string[]).includes(id);
}

/** next-intl namespace for a template's copy: `rules.templates.<id>`. */
export function messageKey<T extends RuleTemplateId>(id: T) {
  return `rules.templates.${id}` as const;
}

/** Default params for a template, freshly allocated (safe to mutate). */
export function defaultParams<T extends RuleTemplateId>(id: T): RuleParams<T> {
  const specs = RULE_TEMPLATES[id].params as Record<string, ParamSpec>;
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(specs)) {
    out[key] = Array.isArray(spec.default) ? [] : spec.default;
  }
  return out as RuleParams<T>;
}

/** The rule_instances rows a brand-new team starts with (minus id/team_id). */
export function defaultRuleInstances(): Array<{
  template_id: RuleTemplateId;
  params: RuleParams;
  enabled: boolean;
  hard: boolean;
}> {
  return RULE_TEMPLATE_IDS.map((id) => ({
    template_id: id,
    params: defaultParams(id),
    enabled: RULE_TEMPLATES[id].defaultEnabled,
    hard: RULE_TEMPLATES[id].defaultHard,
  }));
}

/** Clamp/normalise user-edited params to the template's specs. Unknown keys are dropped. */
export function normalizeParams<T extends RuleTemplateId>(id: T, params: unknown): RuleParams<T> {
  const specs = RULE_TEMPLATES[id].params as Record<string, ParamSpec>;
  const input = (params && typeof params === "object" ? params : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(specs)) {
    const raw = input[key];
    switch (spec.type) {
      case "integer":
      case "number": {
        const n = typeof raw === "number" && Number.isFinite(raw) ? raw : spec.default;
        const v = spec.type === "integer" ? Math.round(n) : n;
        out[key] = Math.min(spec.max, Math.max(spec.min, v));
        break;
      }
      case "boolean":
        out[key] = typeof raw === "boolean" ? raw : spec.default;
        break;
      case "fixedDays":
      case "memberPairs":
        out[key] = Array.isArray(raw) ? raw.slice(0, spec.maxItems) : [];
        break;
    }
  }
  return out as RuleParams<T>;
}
