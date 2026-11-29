"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  addHolidayAction,
  removeHolidayAction,
  saveRuleAction,
  toggleHolidayAction,
} from "@/app/t/[teamId]/rules/actions";
import { toast } from "@/components/ui/toast";
import { activityLines, type ActivityLine } from "@/lib/data/activity";
import { cardsFromIssues } from "@/lib/data/fixes";
import { safePrecheck, type PrecheckIssue } from "@/lib/data/precheck";
import { useConflictMessage } from "@/components/team/conflict-cards";
import type { MemberSummary } from "@/lib/data/types";
import { RULE_TEMPLATE_LIST, type RuleCategory } from "@/lib/rules/registry";
import { buildSolveRequest } from "@/lib/solve-request";
import type {
  ActivityRow,
  AvailabilityRow,
  ISOWeekday,
  RuleInstanceRow,
  RuleTemplateId,
  TeamRow,
} from "@/lib/types";
import { ActivityFeed } from "./activity-feed";
import { HolidaysPanel, type HolidayItem } from "./holidays-panel";
import { RuleCard } from "./rule-card";
import { PreferencesBody, RuleBody, type Params } from "./rule-body";

const SAVE_DELAY_MS = 400;
const CATEGORY_ORDER: RuleCategory[] = [
  "coverage",
  "fairness",
  "rest",
  "people",
  "preferences",
  "stability",
];

type SaveState = "idle" | "saving" | "saved";
type Patch = { params?: Params; enabled?: boolean; hard?: boolean };

/** Precheck codes surface under the card they're about. */
const ISSUE_CARD: Record<PrecheckIssue["code"], RuleTemplateId> = {
  notEnoughPeople: "C1",
  nobodyAvailable: "F1",
};

export interface RulesEditorProps {
  team: TeamRow;
  members: MemberSummary[];
  rules: RuleInstanceRow[];
  holidays: HolidayItem[];
  availability: AvailabilityRow[];
  activity: ActivityRow[];
}

export function RulesEditor(props: RulesEditorProps) {
  const { team, members, availability } = props;
  const t = useTranslations("rules");
  const te = useTranslations("team");

  const [rules, setRules] = React.useState<Record<string, RuleInstanceRow>>(() =>
    Object.fromEntries(props.rules.map((r) => [r.template_id, r])),
  );
  const [coverage, setCoverage] = React.useState({
    weekday: team.coverage_weekday,
    weekend: team.coverage_weekend,
    holiday: team.coverage_holiday,
  });
  const [holidays, setHolidays] = React.useState(props.holidays);
  const [activity, setActivity] = React.useState(props.activity);
  const [saveState, setSaveState] = React.useState<SaveState>("idle");

  /* ------------------------------ autosave queue ----------------------------- */

  const pending = React.useRef(new Map<string, Patch>());
  const timers = React.useRef(new Map<string, number>());
  const chain = React.useRef(new Map<string, Promise<void>>());
  const inflight = React.useRef(0);
  const saved = React.useRef(rules); // last state the server confirmed, for rollback

  const begin = () => {
    inflight.current++;
    setSaveState("saving");
  };
  const end = () => {
    inflight.current--;
    if (inflight.current === 0 && timers.current.size === 0) setSaveState("saved");
  };

  const flush = React.useCallback(
    (id: string) => {
      timers.current.delete(id);
      const patch = pending.current.get(id);
      pending.current.delete(id);
      if (!patch) return;
      const run = async () => {
        const res = await saveRuleAction({ teamId: team.id, templateId: id, ...patch });
        if (res.ok) {
          saved.current = { ...saved.current, [id]: res.data.rule };
          setActivity(res.data.activity);
        } else {
          toast.error(te(`errors.${res.error}`), { description: t("autosaveFailed") });
          const back = saved.current[id];
          if (back) setRules((r) => ({ ...r, [id]: back }));
        }
      };
      begin();
      chain.current.set(id, (chain.current.get(id) ?? Promise.resolve()).then(run).finally(end));
    },
    [team.id, t, te],
  );

  const update = (id: RuleTemplateId, patch: Patch) => {
    setRules((r) => {
      const current = r[id];
      if (!current) return r;
      return {
        ...r,
        [id]: {
          ...current,
          ...(patch.params ? { params: patch.params as RuleInstanceRow["params"] } : {}),
          ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
          ...(patch.hard !== undefined ? { hard: patch.hard } : {}),
        } as RuleInstanceRow,
      };
    });
    if (id === "C1" && patch.params) {
      const p = patch.params as { weekday: number; weekend: number; holiday: number };
      setCoverage({ weekday: p.weekday, weekend: p.weekend, holiday: p.holiday });
    }
    pending.current.set(id, { ...pending.current.get(id), ...patch });
    window.clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      window.setTimeout(() => flush(id), SAVE_DELAY_MS),
    );
    setSaveState("saving");
  };

  // Don't lose a change made in the last 400 ms when someone navigates away.
  React.useEffect(() => {
    const timerMap = timers.current;
    return () => {
      for (const id of [...timerMap.keys()]) {
        window.clearTimeout(timerMap.get(id));
        flush(id);
      }
    };
  }, [flush]);

  /* -------------------------------- holidays --------------------------------- */

  const wrapHoliday = async (
    run: () => Promise<{ ok: boolean; activity?: ActivityRow[]; error?: string }>,
  ) => {
    begin();
    const res = await run();
    end();
    if (res.ok && res.activity) setActivity(res.activity);
    else if (!res.ok) toast.error(te(`errors.${(res.error ?? "unknown") as "unknown"}`));
    return res.ok;
  };

  const toggleHoliday = async (date: string, enabled: boolean) => {
    setHolidays((h) => h.map((x) => (x.date === date ? { ...x, enabled } : x)));
    const ok = await wrapHoliday(async () => {
      const r = await toggleHolidayAction({ teamId: team.id, date, enabled });
      return r.ok ? { ok: true, activity: r.data.activity } : r;
    });
    if (!ok) setHolidays((h) => h.map((x) => (x.date === date ? { ...x, enabled: !enabled } : x)));
  };

  const addHoliday = (date: string, name: string) =>
    wrapHoliday(async () => {
      const r = await addHolidayAction({ teamId: team.id, date, name });
      if (r.ok) {
        setHolidays((h) =>
          [...h.filter((x) => x.date !== date), { date, name, enabled: true, custom: true }].sort(
            (a, b) => a.date.localeCompare(b.date),
          ),
        );
        return { ok: true, activity: r.data.activity };
      }
      return r;
    });

  const removeHoliday = async (date: string) => {
    const before = holidays;
    setHolidays((h) => h.filter((x) => x.date !== date));
    const ok = await wrapHoliday(async () => {
      const r = await removeHolidayAction({ teamId: team.id, date });
      return r.ok ? { ok: true, activity: r.data.activity } : r;
    });
    if (!ok) setHolidays(before);
  };

  /* -------------------------------- precheck --------------------------------- */

  const conflictCards = React.useMemo(() => {
    const req = buildSolveRequest({
      team: {
        year: team.year,
        coverage_weekday: coverage.weekday,
        coverage_weekend: coverage.weekend,
        coverage_holiday: coverage.holiday,
      },
      members,
      availability,
      holidays,
      rules: Object.values(rules),
    });
    return cardsFromIssues(safePrecheck(req), req);
  }, [team.year, coverage, members, availability, holidays, rules]);

  const message = useConflictMessage();
  const issueTexts = React.useMemo(() => {
    const out = new Map<RuleTemplateId, string[]>();
    for (const card of conflictCards) {
      const target = card.code ? ISSUE_CARD[card.code] : "C1";
      out.set(target, [...(out.get(target) ?? []), message(card)]);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conflictCards]);

  /* ------------------------------- rendering --------------------------------- */

  const people = members.map((m) => ({ id: m.id, name: m.name }));
  const names = React.useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members]);
  const holidayNames = React.useMemo(
    () => new Map(holidays.map((h) => [h.date, h.name])),
    [holidays],
  );
  const lines: ActivityLine[] = React.useMemo(() => {
    const created = activity.find((a) => a.action === "team.created");
    const seedUntil = created ? Date.parse(created.created_at) + 120_000 : undefined;
    return activityLines(activity, { holidayNames, seedUntil }, [
      "param",
      "enabled",
      "hard",
      "coverage",
      "teamRenamed",
      "holiday",
    ]).filter((l) => !(l.change.type === "param" && l.change.templateId === "C1"));
  }, [activity, holidayNames]);

  const get = (id: RuleTemplateId): RuleInstanceRow | undefined => rules[id];
  const paramsOf = (id: RuleTemplateId): Params => {
    const p = (get(id)?.params ?? {}) as Params;
    // The team's columns are the source of truth for coverage.
    return id === "C1" ? { ...p, ...coverage } : p;
  };

  const cards = RULE_TEMPLATE_LIST.filter((tpl) => tpl.id !== "A3");

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="flex min-w-0 flex-col gap-8">
        <div
          role="status"
          aria-live="polite"
          data-testid="save-state"
          className="-mt-2 flex h-5 items-center gap-1.5 text-xs text-muted-foreground"
        >
          {saveState === "saving" ? (
            <>
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> {t("saving")}
            </>
          ) : saveState === "saved" ? (
            <>
              <Check className="size-3.5 text-success" aria-hidden /> {t("saved")}
            </>
          ) : (
            t("autosave")
          )}
        </div>

        {CATEGORY_ORDER.map((category) => {
          const inCategory = cards.filter((c) => c.category === category && get(c.id));
          if (!inCategory.length) return null;
          return (
            <div key={category} className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold tracking-tight">
                {t(`categories.${category}`)}
              </h2>
              {inCategory.map((tpl) => {
                const rule = get(tpl.id)!;
                const isPrefs = tpl.group === "preferences";
                const a3 = get("A3");
                return (
                  <RuleCard
                    key={tpl.id}
                    template={tpl}
                    title={isPrefs ? t("groups.preferences.name") : t(`templates.${tpl.id}.name`)}
                    enabled={rule.enabled}
                    hard={rule.hard}
                    showHardness={!isPrefs}
                    onEnabled={(enabled) => update(tpl.id, { enabled })}
                    onHard={(hard) => update(tpl.id, { hard })}
                    issues={issueTexts.get(tpl.id)}
                  >
                    {isPrefs && a3 ? (
                      <PreferencesBody
                        a2={paramsOf("A2")}
                        a3={paramsOf("A3")}
                        onA2={(params) => update("A2", { params })}
                        onA3={(params) => update("A3", { params })}
                      />
                    ) : (
                      <RuleBody
                        templateId={tpl.id}
                        params={paramsOf(tpl.id)}
                        disabled={!rule.enabled}
                        people={people}
                        weekStart={team.week_start as ISOWeekday}
                        onParams={(params) => update(tpl.id, { params })}
                      />
                    )}
                  </RuleCard>
                );
              })}
            </div>
          );
        })}

        <HolidaysPanel
          year={team.year}
          holidays={holidays}
          onToggle={(d, v) => void toggleHoliday(d, v)}
          onAdd={addHoliday}
          onRemove={(d) => void removeHoliday(d)}
        />
      </div>

      <aside className="lg:sticky lg:top-32">
        <ActivityFeed lines={lines} names={names} />
      </aside>
    </div>
  );
}
