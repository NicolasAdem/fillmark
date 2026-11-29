"use client";

import { ChevronUp, Eraser, Redo2, Undo2, WandSparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { STATE_CLASSES, StateSwatch } from "@/components/ui/availability-state";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
} from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BRUSHES, type Brush } from "./types";

/** Swatch for a brush; Available shows the eraser. */
export function BrushSwatch({
  brush,
  label,
  size = "md",
}: {
  brush: Brush;
  label: string;
  size?: "sm" | "md" | "lg";
}) {
  if (brush === "A") {
    return (
      <span
        role={label ? "img" : undefined}
        aria-label={label || undefined}
        aria-hidden={label ? undefined : true}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-[5px]",
          size === "sm" && "size-4 [&_svg]:size-3",
          size === "md" && "size-6 [&_svg]:size-3.5",
          size === "lg" && "size-9 rounded-md [&_svg]:size-4",
          STATE_CLASSES.A,
        )}
      >
        <Eraser aria-hidden />
      </span>
    );
  }
  return label ? (
    <StateSwatch state={brush} label={label} size={size} />
  ) : (
    <StateSwatch
      state={brush}
      label=""
      size={size}
      role="presentation"
      aria-hidden
      title={undefined}
    />
  );
}

export interface BrushControlsProps {
  brush: Brush;
  onBrush: (b: Brush) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onPatterns: () => void;
}

/** Desktop: floating pill toolbar, bottom centre. */
export const BrushToolbar = React.memo(function BrushToolbar(props: BrushControlsProps) {
  const t = useTranslations("painter");
  const { brush, onBrush } = props;
  return (
    <div
      role="toolbar"
      aria-label={t("toolbar.label")}
      className="fixed bottom-6 left-1/2 z-30 hidden -translate-x-1/2 items-center gap-1 rounded-full border bg-popover/95 p-1.5 shadow-lg backdrop-blur-md md:flex"
    >
      <div data-coach="brushes" className="flex items-center gap-1">
        {BRUSHES.map((b, i) => {
          const active = b === brush;
          return (
            <button
              key={b}
              type="button"
              aria-pressed={active}
              title={t("brushes.hint", { name: t(`brushes.${b}`), key: i + 1 })}
              onClick={() => onBrush(b)}
              className={cn(
                "flex h-10 press items-center gap-2 rounded-full pr-3 pl-2 text-sm font-medium whitespace-nowrap transition-colors",
                active
                  ? "bg-primary-soft text-primary-soft-foreground ring-1 ring-primary/25"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <BrushSwatch brush={b} label="" size="sm" />
              <span>{t(`brushes.${b}`)}</span>
              <kbd
                aria-hidden
                className={cn(
                  "tabular rounded px-1 font-sans text-[10px] leading-4",
                  active ? "bg-card/70" : "bg-muted text-subtle-foreground",
                )}
              >
                {i + 1}
              </kbd>
            </button>
          );
        })}
      </div>
      <span aria-hidden className="mx-1 h-6 w-px bg-border" />
      <Button
        variant="ghost"
        size="icon"
        className="rounded-full"
        aria-label={t("toolbar.undo")}
        title={t("toolbar.undo")}
        disabled={!props.canUndo}
        onClick={props.onUndo}
      >
        <Undo2 />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="rounded-full"
        aria-label={t("toolbar.redo")}
        title={t("toolbar.redo")}
        disabled={!props.canRedo}
        onClick={props.onRedo}
      >
        <Redo2 />
      </Button>
      <span aria-hidden className="mx-1 h-6 w-px bg-border" />
      <Button
        data-coach="patterns"
        variant="soft"
        className="rounded-full"
        onClick={props.onPatterns}
      >
        <WandSparkles />
        {t("toolbar.patterns")}
      </Button>
    </div>
  );
});

/** Phones: a dock above the tab bar; the brush opens a bottom sheet. */
export const MobileDock = React.memo(function MobileDock(props: BrushControlsProps) {
  const t = useTranslations();
  const { brush, onBrush } = props;
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <div
        role="toolbar"
        aria-label={t("painter.toolbar.label")}
        className="fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] z-30 flex items-center gap-1.5 rounded-2xl border bg-popover/95 p-1.5 shadow-lg backdrop-blur-md md:hidden"
      >
        <button
          type="button"
          data-coach="brushes"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="flex h-11 min-w-0 flex-1 press items-center gap-2.5 rounded-xl bg-primary-soft px-3 text-left text-sm font-medium text-primary-soft-foreground"
        >
          <BrushSwatch brush={brush} label="" />
          <span className="truncate">
            {t("painter.toolbar.brush", { name: t(`painter.brushes.${brush}`) })}
          </span>
          <ChevronUp className="ml-auto size-4 shrink-0" aria-hidden />
        </button>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t("painter.toolbar.undo")}
          disabled={!props.canUndo}
          onClick={props.onUndo}
        >
          <Undo2 />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t("painter.toolbar.redo")}
          disabled={!props.canRedo}
          onClick={props.onRedo}
        >
          <Redo2 />
        </Button>
        <Button
          data-coach="patterns"
          variant="outline"
          size="icon"
          className="size-11"
          aria-label={t("painter.toolbar.patterns")}
          onClick={props.onPatterns}
        >
          <WandSparkles />
        </Button>
      </div>
      <BottomSheet open={open} onOpenChange={setOpen}>
        <BottomSheetContent>
          <BottomSheetTitle>{t("painter.toolbar.brushSheetTitle")}</BottomSheetTitle>
          <BottomSheetDescription>{t("painter.toolbar.brushSheetBody")}</BottomSheetDescription>
          <ul className="mt-4 flex flex-col gap-1.5" role="list">
            {BRUSHES.map((b) => {
              const active = b === brush;
              return (
                <li key={b}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      onBrush(b);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex min-h-14 w-full press items-center gap-3 rounded-xl border px-3 py-2 text-left",
                      active ? "border-primary/40 bg-primary-soft" : "bg-card",
                    )}
                  >
                    <BrushSwatch brush={b} label="" size="lg" />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[15px] font-medium">
                        {b === "A" ? t("painter.brushes.eraser") : t(`painter.brushes.${b}`)}
                      </span>
                      <span className="text-[13px] text-muted-foreground">
                        {t(`states.${b}.description`)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
});
