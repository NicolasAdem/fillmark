"use client";

import { History } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { type ActivityChange, type ActivityLine } from "@/lib/data/activity";
import { isRuleTemplateId } from "@/lib/rules/registry";
import { Card } from "@/components/ui/card";

type Names = ReadonlyMap<string, string>;

/** One activity line as a sentence: "Ben changed max days in a row to 2". */
export function useActivitySentence() {
  const t = useTranslations("rules.activity");
  const tr = useTranslations("rules");
  const format = useFormatter();

  return React.useCallback(
    (line: ActivityLine, names: Names): string => {
      const name = (line.memberId && names.get(line.memberId)) || t("someone");
      const c: ActivityChange = line.change;
      const ruleName = (id: string) => (isRuleTemplateId(id) ? tr(`templates.${id}.name`) : id);
      switch (c.type) {
        case "param": {
          const key = `${c.templateId}.${c.paramKey}`;
          const what = t.has(`params.${key}` as never) ? t(`params.${key}` as never) : c.paramKey;
          if (typeof c.value === "number" || typeof c.value === "string") {
            return t("param", { name, what, value: c.value });
          }
          if (typeof c.value === "boolean") {
            return t("paramBool", { name, what, on: c.value ? "yes" : "no" });
          }
          return t("paramList", { name, what });
        }
        case "enabled":
          return t("enabled", { name, rule: ruleName(c.templateId), on: c.enabled ? "yes" : "no" });
        case "hard":
          return t("hard", { name, rule: ruleName(c.templateId), strict: c.hard ? "yes" : "no" });
        case "coverage":
          return t("coverage", { name, kind: t(`kinds.${c.kind}`), value: c.value });
        case "override": {
          const date = c.date ? format.dateTime(new Date(`${c.date}T00:00:00Z`), "short") : "";
          return c.required === null
            ? t("overrideRemoved", { name, date })
            : t("override", { name, date, value: c.required });
        }
        case "teamRenamed":
          return t("teamRenamed", { name, team: c.name });
        case "holiday":
          return t(`holiday.${c.change}`, {
            name,
            holiday: c.name,
            date: c.date ? format.dateTime(new Date(`${c.date}T00:00:00Z`), "short") : "",
          });
        default:
          return "";
      }
    },
    [t, tr, format],
  );
}

export function ActivityFeed({ lines, names }: { lines: ActivityLine[]; names: Names }) {
  const t = useTranslations("rules.activity");
  const sentence = useActivitySentence();
  const format = useFormatter();
  const shown = lines.slice(0, 8);

  return (
    <Card className="flex flex-col gap-3 p-5" data-testid="activity-feed">
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <History className="size-4 text-muted-foreground" aria-hidden /> {t("title")}
      </h2>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {shown.map((line, i) => (
            <li key={`${line.id}-${i}`} className="flex flex-col text-sm">
              <span className="text-pretty">{sentence(line, names)}</span>
              <time dateTime={line.at} className="text-xs text-muted-foreground">
                {format.dateTime(new Date(line.at), "short")}
              </time>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
