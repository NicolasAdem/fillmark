"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { InlineNumber } from "@/components/team/fields";
import { Toggle } from "@/components/ui/toggle";
import { RULE_TEMPLATES, type ParamSpec } from "@/lib/rules/registry";
import type { FixedDay, ISOWeekday, MemberPair, RuleTemplateId } from "@/lib/types";
import { FixedDaysEditor, NeverTogetherEditor } from "./people-editors";

export type Params = Record<string, unknown>;

/** Which numeric params fill the sentence slots {n1}, {n2}, {n3} (and tags <i1>…). */
const SLOTS: Partial<Record<RuleTemplateId, string[]>> = {
  C1: ["weekday", "weekend", "holiday"],
  F1: ["band"],
  F2: ["band"],
  F3: ["band"],
  S1: ["maxInARow"],
  S2: ["restDays"],
};

/** Boolean params that sit under the sentence as a small switch. */
const SWITCHES: Partial<Record<RuleTemplateId, string[]>> = {
  F1: ["proportional"],
  ST1: ["lockPast"],
};

interface Person {
  id: string;
  name: string;
}

function numberSpec(id: RuleTemplateId, key: string) {
  const spec = (RULE_TEMPLATES[id].params as Record<string, ParamSpec>)[key];
  if (spec && (spec.type === "integer" || spec.type === "number")) return spec;
  return { min: 0, max: 99, step: 1 };
}

/**
 * The plain-English sentence for one template, with its numbers editable in place:
 * "Nobody works more than [1] day in a row."
 */
export function RuleBody({
  templateId,
  params,
  disabled,
  people,
  weekStart,
  onParams,
}: {
  templateId: RuleTemplateId;
  params: Params;
  disabled?: boolean;
  people: Person[];
  weekStart: ISOWeekday;
  onParams: (next: Params) => void;
}) {
  const t = useTranslations("rules");
  const tp = useTranslations(`rules.templates.${templateId}.params` as "rules.templates.F1.params");

  const slots = SLOTS[templateId] ?? [];
  const values: Record<string, number | ((chunks: React.ReactNode) => React.ReactNode)> = {};
  slots.forEach((key, i) => {
    const spec = numberSpec(templateId, key);
    const n = Number(params[key] ?? 0);
    values[`n${i + 1}`] = n;
    values[`i${i + 1}`] = () => (
      <InlineNumber
        key={key}
        value={n}
        min={spec.min}
        max={spec.max}
        label={t("numberLabel", { what: (tp as (k: string) => string)(key) })}
        disabled={disabled}
        onChange={(v) => onParams({ ...params, [key]: v })}
      />
    );
  });

  const hasSentence = !["W4", "P1"].includes(templateId);

  return (
    <div className="flex flex-col gap-3">
      {hasSentence ? (
        <p className="text-[15px] leading-9 text-pretty sm:text-base">
          {t.rich(`cards.${templateId}` as "cards.S1", values as never)}
        </p>
      ) : (
        <p className="text-[15px] text-pretty text-muted-foreground">
          {t(`cards.${templateId}` as "cards.W4")}
        </p>
      )}

      {templateId === "W4" ? (
        <FixedDaysEditor
          value={(params.fixedDays as FixedDay[] | undefined) ?? []}
          people={people}
          weekStart={weekStart}
          disabled={disabled}
          onChange={(fixedDays) => onParams({ ...params, fixedDays })}
        />
      ) : null}
      {templateId === "P1" ? (
        <NeverTogetherEditor
          value={(params.pairs as MemberPair[] | undefined) ?? []}
          people={people}
          disabled={disabled}
          onChange={(pairs) => onParams({ ...params, pairs })}
        />
      ) : null}

      {(SWITCHES[templateId] ?? []).map((key) => (
        <Toggle
          key={key}
          disabled={disabled}
          checked={params[key] !== false}
          onCheckedChange={(v) => onParams({ ...params, [key]: v })}
          label={(tp as (k: string) => string)(key)}
          className="max-w-sm"
        />
      ))}
    </div>
  );
}

/** Preferences: A2 + A3 as one sentence with three numbers. */
export function PreferencesBody({
  a2,
  a3,
  onA2,
  onA3,
}: {
  a2: Params;
  a3: Params;
  onA2: (next: Params) => void;
  onA3: (next: Params) => void;
}) {
  const t = useTranslations("rules");
  const s2 = numberSpec("A2", "weight");
  const s3 = numberSpec("A3", "weight");
  const sMax = numberSpec("A3", "maxPerMonth");
  const w2 = Number(a2.weight ?? 2);
  const w3 = Number(a3.weight ?? 3);
  const max = Number(a3.maxPerMonth ?? 6);
  return (
    <p className="text-[15px] leading-9 text-pretty sm:text-base">
      {t.rich("cards.preferences", {
        n1: w2,
        n2: w3,
        n3: max,
        i1: () => (
          <InlineNumber
            value={w2}
            min={s2.min}
            max={s2.max}
            step={"step" in s2 ? s2.step : 1}
            label={t("numberLabel", { what: t("templates.A2.name") })}
            onChange={(v) => onA2({ ...a2, weight: v })}
          />
        ),
        i2: () => (
          <InlineNumber
            value={w3}
            min={s3.min}
            max={s3.max}
            step={"step" in s3 ? s3.step : 1}
            label={t("numberLabel", { what: t("templates.A3.name") })}
            onChange={(v) => onA3({ ...a3, weight: v })}
          />
        ),
        i3: () => (
          <InlineNumber
            value={max}
            min={sMax.min}
            max={sMax.max}
            label={t("numberLabel", { what: t("templates.A3.params.maxPerMonth") })}
            onChange={(v) => onA3({ ...a3, maxPerMonth: v })}
          />
        ),
      })}
    </p>
  );
}
