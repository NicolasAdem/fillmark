"use client";

/**
 * Pointer painting for the year canvas, by event delegation on one container (no per-cell
 * listeners, so 365 cells cost nothing).
 *
 * - Mouse / pen: press paints at once; drag extends the stroke across days, weeks and months
 *   (pointer capture keeps the stroke alive outside the canvas). Shift-click paints a range.
 * - Touch: a quick tap paints one day. Long-press, then drag, paints a stroke. Anything else
 *   is a normal scroll or swipe, so the page and the month pager still move.
 * Moves are coalesced to one per animation frame.
 */
import * as React from "react";
import type { ISODate } from "@/lib/types";
import { useLatest } from "./hooks";

export const LONG_PRESS_MS = 320;
const MOVE_TOLERANCE_PX = 8;

export interface PaintGestureHandlers {
  onStrokeStart(date: ISODate): void;
  onStrokeMove(date: ISODate): void;
  onStrokeEnd(): void;
  /** Shift-click: paint from the last anchor to `date`. */
  onRange(date: ISODate): void;
  /** Keyboard focus follows the pointer. */
  onFocusDate(date: ISODate): void;
  /** True while a stroke is live (for styling and suppressing tooltips). */
  onPaintingChange?(painting: boolean): void;
}

function cellDate(node: EventTarget | Element | null, root: HTMLElement): ISODate | null {
  const el = (node as Element | null)?.closest?.("[data-date]") as HTMLElement | null;
  if (!el || !root.contains(el) || el.getAttribute("aria-disabled") === "true") return null;
  return el.dataset.date ?? null;
}

export function usePaintGestures(
  ref: React.RefObject<HTMLElement | null>,
  handlers: PaintGestureHandlers,
  enabled: boolean,
) {
  const h = useLatest(handlers);

  React.useEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;

    let mode: "idle" | "mouse" | "pressing" | "touch" = "idle";
    let pointerId = -1;
    let startX = 0;
    let startY = 0;
    let pressDate: ISODate | null = null;
    let lastDate: ISODate | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    let point: { x: number; y: number } | null = null;

    const setPainting = (on: boolean) => {
      if (on) root.dataset.painting = "true";
      else delete root.dataset.painting;
      h.current.onPaintingChange?.(on);
    };

    const processPoint = () => {
      frame = 0;
      if (!point) return;
      const date = cellDate(document.elementFromPoint(point.x, point.y), root);
      point = null;
      if (date && date !== lastDate) {
        lastDate = date;
        h.current.onStrokeMove(date);
      }
    };

    const finish = (commit: boolean) => {
      if (frame) cancelAnimationFrame(frame);
      if (commit) processPoint();
      frame = 0;
      clearTimeout(timer);
      if (mode === "mouse" || mode === "touch") {
        h.current.onStrokeEnd();
        setPainting(false);
      }
      if (root.hasPointerCapture?.(pointerId)) root.releasePointerCapture(pointerId);
      mode = "idle";
      pointerId = -1;
      pressDate = null;
      lastDate = null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (mode !== "idle" || !e.isPrimary) return;
      const date = cellDate(e.target, root);
      if (!date) return;
      if (e.pointerType === "touch") {
        mode = "pressing";
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        pressDate = date;
        timer = setTimeout(() => {
          if (mode !== "pressing" || !pressDate) return;
          mode = "touch";
          lastDate = pressDate;
          navigator.vibrate?.(8);
          setPainting(true);
          h.current.onFocusDate(pressDate);
          h.current.onStrokeStart(pressDate);
        }, LONG_PRESS_MS);
        return;
      }
      if (e.button !== 0) return;
      e.preventDefault(); // no text selection, no native drag
      if (e.shiftKey) {
        h.current.onRange(date);
        h.current.onFocusDate(date);
        return;
      }
      h.current.onFocusDate(date);
      mode = "mouse";
      pointerId = e.pointerId;
      lastDate = date;
      root.setPointerCapture(e.pointerId);
      setPainting(true);
      h.current.onStrokeStart(date);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (mode === "pressing") {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_TOLERANCE_PX) {
          clearTimeout(timer);
          mode = "idle";
          pointerId = -1;
        }
        return;
      }
      if (mode !== "mouse" && mode !== "touch") return;
      point = { x: e.clientX, y: e.clientY };
      if (!frame) frame = requestAnimationFrame(processPoint);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (mode === "pressing" && pressDate) {
        // A quick tap paints (or clears) one day.
        const date = pressDate;
        clearTimeout(timer);
        mode = "idle";
        pointerId = -1;
        h.current.onFocusDate(date);
        h.current.onStrokeStart(date);
        h.current.onStrokeEnd();
        return;
      }
      finish(true);
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      finish(false);
    };

    // Once a long-press has started a stroke, stop the browser from scrolling.
    const onTouchMove = (e: TouchEvent) => {
      if (mode === "touch" && e.cancelable) e.preventDefault();
    };
    const onContextMenu = (e: Event) => {
      if (mode !== "idle") e.preventDefault();
    };
    const onLostCapture = (e: PointerEvent) => {
      if (mode === "mouse" && e.pointerId === pointerId) finish(true);
    };

    root.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("pointermove", onPointerMove);
    root.addEventListener("pointerup", onPointerUp);
    root.addEventListener("pointercancel", onPointerCancel);
    root.addEventListener("lostpointercapture", onLostCapture);
    root.addEventListener("touchmove", onTouchMove, { passive: false });
    root.addEventListener("contextmenu", onContextMenu);
    return () => {
      finish(false);
      root.removeEventListener("pointerdown", onPointerDown);
      root.removeEventListener("pointermove", onPointerMove);
      root.removeEventListener("pointerup", onPointerUp);
      root.removeEventListener("pointercancel", onPointerCancel);
      root.removeEventListener("lostpointercapture", onLostCapture);
      root.removeEventListener("touchmove", onTouchMove);
      root.removeEventListener("contextmenu", onContextMenu);
    };
  }, [ref, enabled, h]);
}
