"use client";

import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import * as React from "react";
import { Toaster as Sonner, toast } from "sonner";

export { toast };

/** Mount once (app/providers.tsx). Bottom-centre on phones, bottom-right on desktop. */
export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-center"
      offset={{ bottom: 88 }}
      mobileOffset={{ bottom: 88 }}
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
