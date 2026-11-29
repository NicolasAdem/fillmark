"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { InlineSelect } from "@/components/team/fields";
import { Button } from "@/components/ui/button";
import { weekdayLabels } from "@/lib/i18n/format";
import type { FixedDay, ISOWeekday, MemberPair } from "@/lib/types";

interface Person {
  id: string;
  name: string;
}

const iconButton =
  "inline-flex size-8 shrink-0 press items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground";

/** "Anna always works Tuesdays": pick a person and a weekday. */
export function FixedDaysEditor({
  value,
  people,
  weekStart,
  disabled,
  onChange,
}: {
  value: FixedDay[];
  people: Person[];
  weekStart: ISOWeekday;
  disabled?: boolean;
  onChange: (next: FixedDay[]) => void;
}) {
  const t = useTranslations("rules.people");
  const days = React.useMemo(() => weekdayLabels(weekStart, "long"), [weekStart]);
  const first = people[0];

  return (
    <div className="flex flex-col gap-2">
      {value.map((row, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 text-[15px]">
          <InlineSelect
            aria-label={t("person")}
            disabled={disabled}
            value={row.memberId}
            onChange={(e) =>
              onChange(value.map((r, j) => (j === i ? { ...r, memberId: e.target.value } : r)))
            }
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </InlineSelect>
          <span>{t("alwaysWorks")}</span>
          <InlineSelect
            aria-label={t("weekday")}
            disabled={disabled}
            value={row.weekday}
            onChange={(e) =>
              onChange(
                value.map((r, j) =>
                  j === i ? { ...r, weekday: Number(e.target.value) as ISOWeekday } : r,
                ),
              )
            }
          >
            {days.map((d) => (
              <option key={d.weekday} value={d.weekday}>
                {t("weekdayPlural", { day: d.label })}
              </option>
            ))}
          </InlineSelect>
          <button
            type="button"
            className={iconButton}
            disabled={disabled}
            aria-label={t("remove")}
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noneFixed")}</p>
      ) : null}
      <Button
        size="sm"
        variant="soft"
        className="w-fit"
        disabled={disabled || !first}
        onClick={() =>
          first && onChange([...value, { memberId: first.id, weekday: days[0]?.weekday ?? 1 }])
        }
      >
        <Plus aria-hidden /> {t("addFixed")}
      </Button>
    </div>
  );
}

/** "Anna and Ben never work the same day": two different people per row. */
export function NeverTogetherEditor({
  value,
  people,
  disabled,
  onChange,
}: {
  value: MemberPair[];
  people: Person[];
  disabled?: boolean;
  onChange: (next: MemberPair[]) => void;
}) {
  const t = useTranslations("rules.people");

  const setPair = (i: number, side: 0 | 1, id: string) => {
    const [a, b] = value[i]!;
    let next: MemberPair = side === 0 ? [id, b] : [a, id];
    if (next[0] === next[1]) {
      // Never the same person twice: nudge the other side to someone else.
      const other = people.find((p) => p.id !== id)?.id ?? id;
      next = side === 0 ? [id, other] : [other, id];
    }
    onChange(value.map((p, j) => (j === i ? next : p)));
  };

  const addPair = () => {
    const [a, b] = people;
    if (a && b) onChange([...value, [a.id, b.id]]);
  };

  const options = (
    <>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </>
  );

  return (
    <div className="flex flex-col gap-2">
      {value.map(([a, b], i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 text-[15px]">
          <InlineSelect
            aria-label={t("personA")}
            disabled={disabled}
            value={a}
            onChange={(e) => setPair(i, 0, e.target.value)}
          >
            {options}
          </InlineSelect>
          <span>{t("and")}</span>
          <InlineSelect
            aria-label={t("personB")}
            disabled={disabled}
            value={b}
            onChange={(e) => setPair(i, 1, e.target.value)}
          >
            {options}
          </InlineSelect>
          <span>{t("neverTogether")}</span>
          <button
            type="button"
            className={iconButton}
            disabled={disabled}
            aria-label={t("remove")}
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("nonePairs")}</p>
      ) : null}
      <Button
        size="sm"
        variant="soft"
        className="w-fit"
        disabled={disabled || people.length < 2}
        onClick={addPair}
      >
        <Plus aria-hidden /> {t("addPair")}
      </Button>
    </div>
  );
}
