"use client";

import { useInView } from "motion/react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { PERSON_PALETTE } from "@/lib/brand";
import type { MemberStats } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CountUp } from "./count-up";
import type { ViewPerson } from "./types";

const METRICS = ["total", "hours", "weekends", "holidays"] as const;
type Metric = (typeof METRICS)[number];

interface Row extends MemberStats {
  person: ViewPerson;
  name: string;
  fill: string;
}

const ZERO: MemberStats = {
  total: 0,
  weekends: 0,
  holidays: 0,
  hours: 0,
  prefHonored: 0,
  prefTotal: 0,
  longestStreak: 0,
};

export function statsRows(people: ViewPerson[], stats: Record<string, MemberStats>): Row[] {
  return people.map((person) => ({
    ...ZERO,
    ...stats[person.id],
    person,
    name: person.name,
    fill: PERSON_PALETTE[person.color].fill,
  }));
}

/** Mean of a metric over everyone (0 for an empty team). */
export function metricAverage(rows: Array<Pick<MemberStats, Metric>>, metric: Metric): number {
  return rows.length ? rows.reduce((sum, r) => sum + r[metric], 0) / rows.length : 0;
}

export interface StatsViewProps {
  people: ViewPerson[];
  stats: Record<string, MemberStats>;
  className?: string;
}

/**
 * Per-person bar charts with a team-average line, one donut for the share of the year, and
 * the totals table. Charts mount (and animate) the first time they scroll into view.
 */
export function StatsView({ people, stats, className }: StatsViewProps) {
  const t = useTranslations("stats");
  const rows = React.useMemo(() => statsRows(people, stats), [people, stats]);
  const totalDays = rows.reduce((s, r) => s + r.total, 0);

  return (
    <div className={cn("flex flex-col gap-5", className)} data-testid="stats-view">
      <div className="grid gap-5 md:grid-cols-2">
        {METRICS.map((m) => (
          <MetricChart key={m} metric={m} rows={rows} />
        ))}
      </div>
      <ShareDonut rows={rows} totalDays={totalDays} />
      <TotalsTable rows={rows} />
      <p className="text-xs text-muted-foreground">{t("footer")}</p>
    </div>
  );
}

/* --------------------------------- charts --------------------------------- */

function useSeen<T extends Element>() {
  const ref = React.useRef<T>(null);
  const seen = useInView(ref, { once: true, amount: 0.25 });
  return [ref, seen] as const;
}

const CHART_H = 230;

function MetricChart({ metric, rows }: { metric: Metric; rows: Row[] }) {
  const t = useTranslations("stats");
  const format = useFormatter();
  const [ref, seen] = useSeen<HTMLDivElement>();
  const avg = metricAverage(rows, metric);
  const useNames = rows.length <= 6;
  const fmt = (n: number) => format.number(n, "oneDecimal");

  return (
    <Card className="flex flex-col gap-2 p-5" data-testid={`chart-${metric}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-base font-semibold tracking-tight">{t(`charts.${metric}`)}</h2>
        <p className="tabular flex items-center gap-1.5 text-xs text-muted-foreground">
          <svg width="18" height="2" aria-hidden className="text-foreground">
            <line
              x1="0"
              y1="1"
              x2="18"
              y2="1"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
          </svg>
          {t("average")}
          <CountUp value={avg} active={seen} format={fmt} className="font-medium text-foreground" />
        </p>
      </div>
      <div
        ref={ref}
        style={{ height: CHART_H }}
        role="img"
        aria-label={t("chartAria", {
          metric: t(`charts.${metric}`),
          values: rows.map((r) => `${r.name} ${r[metric]}`).join(", "),
          average: fmt(avg),
        })}
      >
        {seen ? (
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 480, height: CHART_H }}
          >
            <BarChart data={rows} margin={{ top: 22, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--hairline)" />
              <XAxis
                dataKey={useNames ? "name" : "person.initials"}
                tickLine={false}
                axisLine={false}
                interval={0}
                tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={metric === "hours" ? 52 : 40}
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                tickFormatter={(v: number) => format.number(v)}
              />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  fontSize: 12,
                  color: "var(--popover-foreground)",
                }}
                formatter={(value) => [format.number(Number(value)), t(`charts.${metric}`)]}
              />
              <ReferenceLine
                y={avg}
                stroke="var(--foreground)"
                strokeDasharray="5 4"
                strokeWidth={1.5}
                ifOverflow="extendDomain"
              />
              <Bar
                dataKey={metric}
                radius={[6, 6, 0, 0]}
                maxBarSize={56}
                isAnimationActive
                animationDuration={700}
                animationEasing="ease-out"
              >
                {rows.map((r) => (
                  <Cell key={r.person.id} fill={r.fill} />
                ))}
                <LabelList
                  dataKey={metric}
                  position="top"
                  fontSize={12}
                  fill="var(--foreground)"
                  formatter={(v: unknown) => format.number(Number(v))}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : null}
      </div>
    </Card>
  );
}

function ShareDonut({ rows, totalDays }: { rows: Row[]; totalDays: number }) {
  const t = useTranslations("stats");
  const format = useFormatter();
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <Card
      className="grid gap-4 p-5 sm:grid-cols-[minmax(0,260px)_1fr] sm:items-center"
      data-testid="chart-share"
    >
      <div className="sm:col-span-2">
        <h2 className="text-base font-semibold tracking-tight">{t("share.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("share.body", { days: totalDays })}</p>
      </div>
      <div
        ref={ref}
        className="relative mx-auto aspect-square w-full max-w-[260px]"
        role="img"
        aria-label={t("share.aria", {
          values: rows
            .map(
              (r) => `${r.name} ${format.number(totalDays ? r.total / totalDays : 0, "percent")}`,
            )
            .join(", "),
        })}
      >
        {seen ? (
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 260, height: 260 }}
          >
            <PieChart>
              <Pie
                data={rows}
                dataKey="total"
                nameKey="name"
                innerRadius="62%"
                outerRadius="92%"
                paddingAngle={rows.length > 1 ? 2 : 0}
                stroke="var(--card)"
                strokeWidth={2}
                isAnimationActive
                animationDuration={800}
              >
                {rows.map((r) => (
                  <Cell key={r.person.id} fill={r.fill} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  fontSize: 12,
                  color: "var(--popover-foreground)",
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        ) : null}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <CountUp
            value={totalDays}
            active={seen}
            className="tabular text-3xl font-semibold tracking-tight"
          />
          <span className="text-xs text-muted-foreground">{t("share.center")}</span>
        </div>
      </div>
      <ul className="flex max-w-md flex-col gap-2.5">
        {rows.map((r) => (
          <li key={r.person.id} className="flex items-center gap-3 text-sm">
            <Avatar person={r.person} size="sm" />
            <span className="font-medium">{r.name}</span>
            <span className="tabular ml-auto text-muted-foreground">
              {t("share.days", { count: r.total })}
            </span>
            <span className="tabular w-12 text-right font-semibold">
              <CountUp
                value={totalDays ? (r.total / totalDays) * 100 : 0}
                active={seen}
                format={(n) => `${Math.round(n)}%`}
              />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ---------------------------------- table --------------------------------- */

function TotalsTable({ rows }: { rows: Row[] }) {
  const t = useTranslations("stats.table");
  const format = useFormatter();
  const [ref, seen] = useSeen<HTMLDivElement>();
  const sum = (pick: (r: Row) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const cols: Array<{ key: string; pick: (r: Row) => number }> = [
    { key: "total", pick: (r) => r.total },
    { key: "hours", pick: (r) => r.hours },
    { key: "weekends", pick: (r) => r.weekends },
    { key: "holidays", pick: (r) => r.holidays },
  ];
  const num = (n: number) => format.number(Math.round(n));
  return (
    <Card className="overflow-hidden" data-testid="stats-table">
      <div ref={ref} className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <caption className="sr-only">{t("caption")}</caption>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="px-5 py-3 font-medium">
                {t("person")}
              </th>
              {cols.map((c) => (
                <th key={c.key} scope="col" className="px-3 py-3 text-right font-medium">
                  {t(`cols.${c.key as "total"}`)}
                </th>
              ))}
              <th scope="col" className="px-3 py-3 text-right font-medium">
                {t("cols.streak")}
              </th>
              <th scope="col" className="px-5 py-3 text-right font-medium">
                {t("cols.prefs")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.person.id}
                className="border-b border-hairline"
                data-testid={`stats-row-${r.name}`}
              >
                <th scope="row" className="px-5 py-3 text-left font-medium">
                  <span className="flex items-center gap-2.5">
                    <Avatar person={r.person} size="sm" />
                    {r.name}
                  </span>
                </th>
                {cols.map((c) => (
                  <td key={c.key} className="tabular px-3 py-3 text-right font-mono">
                    <CountUp value={c.pick(r)} active={seen} format={num} />
                  </td>
                ))}
                <td className="tabular px-3 py-3 text-right font-mono">{r.longestStreak}</td>
                <td className="tabular px-5 py-3 text-right font-mono">
                  {r.prefTotal ? `${r.prefHonored}/${r.prefTotal}` : "–"}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-muted/50 font-semibold">
              <th scope="row" className="px-5 py-3 text-left">
                {t("teamTotal")}
              </th>
              {cols.map((c) => (
                <td key={c.key} className="tabular px-3 py-3 text-right font-mono">
                  <CountUp value={sum(c.pick)} active={seen} format={num} />
                </td>
              ))}
              <td className="tabular px-3 py-3 text-right font-mono">
                {Math.max(0, ...rows.map((r) => r.longestStreak))}
              </td>
              <td className="tabular px-5 py-3 text-right font-mono">
                {sum((r) => r.prefTotal)
                  ? `${sum((r) => r.prefHonored)}/${sum((r) => r.prefTotal)}`
                  : "–"}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}
