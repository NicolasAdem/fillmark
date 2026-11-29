"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";
import { ScheduleList } from "./schedule-list";
import { TeamRibbon } from "./team-ribbon";
import type { ScheduleModel } from "./types";
import { WhatChanged } from "./what-changed";
import type { Assignments } from "@/lib/types";

export type ScheduleViewName = "ribbon" | "list";
const VIEWS: ScheduleViewName[] = ["ribbon", "list"];

export interface ScheduleViewsProps {
  model: ScheduleModel;
  version: number;
  /** The version before this one, if there is one. */
  previous: { version: number; assignments: Assignments } | null;
  initialView?: ScheduleViewName;
  className?: string;
}

/** "What changed" and the two day-by-day views, sharing one "highlight changed days" switch. */
export function ScheduleViews({
  model,
  version,
  previous,
  initialView = "ribbon",
  className,
}: ScheduleViewsProps) {
  const t = useTranslations("schedule");
  const [view, setView] = React.useState<ScheduleViewName>(initialView);
  const [highlight, setHighlight] = React.useState(!!previous);
  const me = model.people.find((p) => p.id === model.meId) ?? null;

  const choose = (next: ScheduleViewName) => {
    setView(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("view", next);
      window.history.replaceState(null, "", url);
    } catch {
      // The address bar is a nicety.
    }
  };

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      {previous ? (
        <WhatChanged
          me={me}
          version={version}
          previousVersion={previous.version}
          assignments={model.assignments}
          previousAssignments={previous.assignments}
          holidays={model.holidays}
          country={model.country}
          highlight={highlight}
          onHighlightChange={setHighlight}
        />
      ) : null}

      <div
        role="tablist"
        aria-label={t("views.label")}
        className="flex w-fit rounded-lg border bg-card p-0.5"
      >
        {VIEWS.map((v) => (
          <button
            key={v}
            id={`view-tab-${v}`}
            role="tab"
            type="button"
            aria-selected={view === v}
            aria-controls={`view-panel-${v}`}
            data-testid={`view-tab-${v}`}
            onClick={() => choose(v)}
            className={cn(
              "h-9 rounded-md px-4 text-sm font-medium transition-colors",
              view === v
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {t(`views.${v}`)}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`view-panel-${view}`}
        aria-labelledby={`view-tab-${view}`}
        key={view}
      >
        {view === "ribbon" ? (
          <TeamRibbon
            model={model}
            previousAssignments={previous?.assignments ?? null}
            highlightChanges={highlight}
          />
        ) : (
          <ScheduleList
            model={model}
            previousAssignments={previous?.assignments ?? null}
            highlightChanges={highlight}
          />
        )}
      </div>
    </div>
  );
}
