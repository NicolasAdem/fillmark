"use client";

import { Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Field, TextInput } from "@/components/team/fields";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Toggle } from "@/components/ui/toggle";
import { parseISODate } from "@/lib/dates";
import type { HolidayRow } from "@/lib/types";

export interface HolidayItem extends Pick<HolidayRow, "date" | "name" | "enabled"> {
  /** Added by the team (not from the public-holiday calendar): can be removed. */
  custom: boolean;
}

export function HolidaysPanel({
  year,
  holidays,
  onToggle,
  onAdd,
  onRemove,
}: {
  year: number;
  holidays: HolidayItem[];
  onToggle: (date: string, enabled: boolean) => void;
  onAdd: (date: string, name: string) => Promise<boolean>;
  onRemove: (date: string) => void;
}) {
  const t = useTranslations("rules.holidays");
  const format = useFormatter();
  const [date, setDate] = React.useState("");
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const byMonth = React.useMemo(() => {
    const groups = new Map<string, HolidayItem[]>();
    for (const h of holidays) {
      const key = h.date.slice(0, 7);
      groups.set(key, [...(groups.get(key) ?? []), h]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [holidays]);

  const enabledCount = holidays.filter((h) => h.enabled).length;
  const canAdd = date.startsWith(`${year}-`) && name.trim().length > 0;

  return (
    <Card className="flex flex-col gap-5 p-5" data-testid="holidays">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">{t("title")}</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          {t("body", { enabled: enabledCount, total: holidays.length })}
        </p>
      </div>

      {byMonth.length === 0 ? (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {byMonth.map(([month, items]) => (
            <div key={month} className="flex flex-col">
              <h3 className="pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {format.dateTime(parseISODate(`${month}-01`), "monthYear")}
              </h3>
              <ul className="divide-y divide-hairline">
                {items.map((h) => (
                  <li key={h.date} className="flex items-center gap-3 py-2.5">
                    <span className="tabular w-28 shrink-0 text-sm text-muted-foreground">
                      {format.dateTime(parseISODate(h.date), "shortWeekday")}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {h.name}
                      {h.custom ? (
                        <Chip variant="primary" size="sm" className="ml-2 align-middle">
                          {t("custom")}
                        </Chip>
                      ) : null}
                    </span>
                    {h.custom ? (
                      <button
                        type="button"
                        aria-label={t("remove", { name: h.name })}
                        className="inline-flex size-8 press items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                        onClick={() => onRemove(h.date)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    ) : null}
                    <Toggle
                      checked={h.enabled}
                      onCheckedChange={(v) => onToggle(h.date, v)}
                      aria-label={t("toggle", { name: h.name })}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <form
        className="flex flex-col gap-3 rounded-xl border border-dashed bg-background p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canAdd) return;
          setBusy(true);
          const ok = await onAdd(date, name.trim());
          setBusy(false);
          if (ok) {
            setDate("");
            setName("");
          }
        }}
      >
        <p className="text-sm font-medium">{t("addTitle")}</p>
        <p className="-mt-2 text-xs text-muted-foreground">{t("addHint")}</p>
        <div className="grid gap-3 sm:grid-cols-[170px_1fr_auto] sm:items-end">
          <Field label={t("date")}>
            {(p) => (
              <TextInput
                {...p}
                type="date"
                min={`${year}-01-01`}
                max={`${year}-12-31`}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            )}
          </Field>
          <Field label={t("name")}>
            {(p) => (
              <TextInput
                {...p}
                value={name}
                maxLength={120}
                placeholder={t("namePlaceholder")}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" variant="soft" className="h-12" disabled={!canAdd} loading={busy}>
            <Plus aria-hidden /> {t("add")}
          </Button>
        </div>
      </form>
    </Card>
  );
}
