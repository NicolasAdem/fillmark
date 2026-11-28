"use client";

import * as React from "react";
import { Drawer } from "vaul";
import { cn } from "@/lib/utils";

/**
 * Mobile-first bottom sheet (drag to dismiss). Use for pickers and quick actions on phones;
 * prefer Dialog on wide screens. Same API shape as Dialog.
 */
export function BottomSheet(props: React.ComponentProps<typeof Drawer.Root>) {
  return <Drawer.Root shouldScaleBackground={false} {...props} />;
}

export const BottomSheetTrigger = Drawer.Trigger;
export const BottomSheetClose = Drawer.Close;

export function BottomSheetContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof Drawer.Content>) {
  return (
    <Drawer.Portal>
      <Drawer.Overlay className="fixed inset-0 z-50 bg-foreground/25" />
      <Drawer.Content
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 mt-24 flex max-h-[90dvh] flex-col rounded-t-2xl border-t bg-popover text-popover-foreground shadow-lg outline-none",
          className,
        )}
        {...props}
      >
        <div aria-hidden className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-border" />
        <div className="overflow-y-auto px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </Drawer.Content>
    </Drawer.Portal>
  );
}

export function BottomSheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof Drawer.Title>) {
  return (
    <Drawer.Title className={cn("text-lg font-semibold tracking-tight", className)} {...props} />
  );
}

export function BottomSheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof Drawer.Description>) {
  return (
    <Drawer.Description className={cn("text-sm text-muted-foreground", className)} {...props} />
  );
}
