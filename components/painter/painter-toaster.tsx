"use client";

import { Toaster } from "@/components/ui/toast";

export const PAINTER_TOASTER = "painter";

/**
 * The painter's own toast lane, so toasts clear the floating toolbar (desktop) and the dock
 * above the tab bar (phones).
 */
export function PainterToaster() {
  return <Toaster id={PAINTER_TOASTER} position="aboveDock" visibleToasts={2} />;
}
