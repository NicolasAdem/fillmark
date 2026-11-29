"use client";

import {
  CalendarPlus,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Link2,
  Lock,
  Printer,
  Share,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { DropdownMenu as Menu } from "radix-ui";
import * as React from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { feedUrl, type FeedView } from "@/lib/export/links";
import { cn } from "@/lib/utils";
import { CalendarDialog } from "./calendar-dialog";
import { readFeedToken } from "./feed-token-store";

export interface ExportMenuProps {
  teamId: string;
  /**
   * Is there an approved schedule? Drafts never leave Fillmark, so when this is false the menu
   * explains why and every item is off. Default true (the server still refuses drafts).
   */
  approved?: boolean;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
  align?: "start" | "center" | "end";
}

const itemClass =
  "flex w-full cursor-default select-none items-center gap-2.5 rounded-md px-2.5 py-2 text-sm outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent";

/**
 * Everything about getting an approved schedule out of Fillmark: add it to a calendar,
 * Excel/CSV, a one-off .ics snapshot, the team feed link and a printable year.
 */
export function ExportMenu({
  teamId,
  approved = true,
  variant = "outline",
  size = "md",
  className,
  align = "end",
}: ExportMenuProps) {
  const t = useTranslations("export.menu");
  const [dialog, setDialog] = React.useState<{ open: boolean; view: FeedView }>({
    open: false,
    view: "mine",
  });
  const base = `/api/feed/download/${encodeURIComponent(teamId)}`;

  async function copyTeamFeed() {
    const token = readFeedToken(teamId);
    if (!token) {
      toast(t("teamFeedNeedsLink"));
      setDialog({ open: true, view: "team" });
      return;
    }
    try {
      await navigator.clipboard.writeText(feedUrl(window.location.origin, token, "team"));
      toast.success(t("teamFeedCopied"));
    } catch {
      toast.error(t("teamFeedFailed"));
      setDialog({ open: true, view: "team" });
    }
  }

  return (
    <>
      <Menu.Root>
        <Menu.Trigger asChild>
          <Button variant={variant} size={size} className={className} aria-label={t("triggerAria")}>
            <Share aria-hidden />
            {t("trigger")}
            <ChevronDown className="opacity-60" aria-hidden />
          </Button>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align={align}
            sideOffset={6}
            className="z-50 w-72 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg duration-150 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
          >
            {!approved ? (
              <div className="mb-1 flex gap-2.5 rounded-md bg-muted px-2.5 py-2 text-xs text-muted-foreground">
                <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  <strong className="block font-medium text-foreground">{t("lockedTitle")}</strong>
                  {t("lockedBody")}
                </span>
              </div>
            ) : null}

            <Menu.Item
              disabled={!approved}
              className={itemClass}
              onSelect={() => setDialog({ open: true, view: "mine" })}
            >
              <CalendarPlus className="size-4 text-muted-foreground" aria-hidden />
              {t("addToCalendar")}
            </Menu.Item>
            <Menu.Item disabled={!approved} className={itemClass} onSelect={copyTeamFeed}>
              <Link2 className="size-4 text-muted-foreground" aria-hidden />
              {t("copyTeamFeed")}
            </Menu.Item>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.Item disabled={!approved} asChild className={itemClass}>
              <a href={`${base}?format=xlsx`} download>
                <FileSpreadsheet className="size-4 text-muted-foreground" aria-hidden />
                {t("downloadExcel")}
              </a>
            </Menu.Item>
            <Menu.Item disabled={!approved} asChild className={itemClass}>
              <a href={`${base}?format=csv`} download>
                <FileText className="size-4 text-muted-foreground" aria-hidden />
                {t("downloadCsv")}
              </a>
            </Menu.Item>
            <Menu.Item disabled={!approved} asChild className={cn(itemClass, "items-start")}>
              <a href={`${base}?format=ics`} download>
                <CalendarPlus className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                <span>
                  {t("downloadIcs")}
                  <span className="block text-xs text-muted-foreground">{t("snapshotHint")}</span>
                </span>
              </a>
            </Menu.Item>
            <Menu.Item disabled={!approved} asChild className={itemClass}>
              <a
                href={`/api/feed/print/${encodeURIComponent(teamId)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Printer className="size-4 text-muted-foreground" aria-hidden />
                {t("printYear")}
              </a>
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>

      <CalendarDialog
        teamId={teamId}
        open={dialog.open}
        initialView={dialog.view}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
      />
    </>
  );
}
