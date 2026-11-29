"use client";

import { useTheme } from "next-themes";
import { Toaster } from "sonner";

export const PAINTER_TOASTER = "painter";

/**
 * The painter's own toast lane, so toasts clear the floating toolbar (desktop) and the dock
 * above the tab bar (phones). Same look as the app Toaster in components/ui/toast.tsx.
 */
export function PainterToaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      id={PAINTER_TOASTER}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-center"
      offset={{ bottom: 96 }}
      mobileOffset={{ bottom: 152 }}
      visibleToasts={2}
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
