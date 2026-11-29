"use client";

import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import * as React from "react";
import { Toaster as Sonner, toast } from "sonner";

export { toast };

/**
 * Where a toaster sits. Both are bottom-centre; they differ in how far they clear the UI
 * below them.
 * - "default": above the tab bar (phones) / page bottom (desktop).
 * - "aboveDock": above a floating toolbar (desktop) and a dock sitting on the tab bar
 *   (phones), e.g. the year painter.
 */
export type ToastPosition = "default" | "aboveDock";

const OFFSETS: Record<ToastPosition, { desktop: number; mobile: number }> = {
  default: { desktop: 88, mobile: 88 },
  aboveDock: { desktop: 96, mobile: 152 },
};

export interface ToasterProps {
  /**
   * A separate lane: toasts reach it with `toast(msg, { toasterId: id })`. Omit for the
   * app's main toaster (mounted once in app/providers.tsx).
   */
  id?: string;
  position?: ToastPosition;
  visibleToasts?: number;
}

/** The app toaster. Mount once (app/providers.tsx); pages may add a lane with `id`. */
export function Toaster({ id, position = "default", visibleToasts }: ToasterProps = {}) {
  const { resolvedTheme } = useTheme();
  const offset = OFFSETS[position];
  return (
    <Sonner
      {...(id ? { id } : {})}
      {...(visibleToasts ? { visibleToasts } : {})}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-center"
      offset={{ bottom: offset.desktop }}
      mobileOffset={{ bottom: offset.mobile }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-xl !border !border-border !bg-popover !text-popover-foreground !shadow-lg !font-sans",
          description: "!text-muted-foreground",
          actionButton: "!bg-primary !text-primary-foreground !rounded-md !font-medium",
        },
      }}
    />
  );
}

/**
 * Toast with an Undo action. Optimistic UI pattern: apply the change, show this, and roll
 * back in `onUndo`.
 *
 *   const undoToast = useUndoToast();
 *   undoToast(t("availability.cleared"), () => restore(previous));
 */
export function useUndoToast() {
  const t = useTranslations("common");
  return React.useCallback(
    (message: React.ReactNode, onUndo: () => void, options?: { duration?: number }) =>
      toast(message, {
        duration: options?.duration ?? 6000,
        action: { label: t("undo"), onClick: onUndo },
      }),
    [t],
  );
}
