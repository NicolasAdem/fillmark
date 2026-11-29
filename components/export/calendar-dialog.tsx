"use client";

import {
  Apple,
  CalendarPlus,
  Check,
  Copy,
  KeyRound,
  Link2Off,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import {
  feedUrl,
  googleSubscribeUrl,
  outlookSubscribeUrl,
  webcalUrl,
  type FeedView,
} from "@/lib/export/links";
import { cn } from "@/lib/utils";
import { feedStatusAction, revokeFeedAction, rotateFeedAction, type FeedStatus } from "./actions";
import { forgetFeedToken, readFeedToken, rememberFeedToken } from "./feed-token-store";

type Phase = "loading" | "ready" | "working";

export interface CalendarDialogProps {
  teamId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Which feed to show first. */
  initialView?: FeedView;
}

/**
 * "Add to my calendar": one-tap buttons for Apple, Google and Outlook, plus the private link
 * itself. Honest about timing, and clear that Fillmark never touches existing events.
 */
export function CalendarDialog({
  teamId,
  open,
  onOpenChange,
  initialView = "mine",
}: CalendarDialogProps) {
  const t = useTranslations("export.dialog");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("close")} className="max-w-lg">
        {/* Mounted only while open, so every opening starts fresh. */}
        <DialogBody teamId={teamId} initialView={initialView} />
      </DialogContent>
    </Dialog>
  );
}

function DialogBody({ teamId, initialView }: { teamId: string; initialView: FeedView }) {
  const t = useTranslations("export.dialog");
  const format = useFormatter();
  const [status, setStatus] = React.useState<FeedStatus | null>(null);
  const [token, setToken] = React.useState<string | null>(null);
  const [phase, setPhase] = React.useState<Phase>("loading");
  const [view, setView] = React.useState<FeedView>(initialView);
  const [confirm, setConfirm] = React.useState<"rotate" | "revoke" | null>(null);
  const [copied, setCopied] = React.useState(false);
  // Only ever rendered in the browser (the dialog body mounts on open).
  const [origin] = React.useState(() => window.location.origin);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const remembered = readFeedToken(teamId);
      const res = await feedStatusAction({ teamId, token: remembered });
      if (cancelled) return;
      if (!res.ok) {
        toast.error(t("errorGeneric"));
        setPhase("ready");
        return;
      }
      setStatus(res.data);
      if (res.data.tokenValid && remembered) setToken(remembered);
      else if (remembered) forgetFeedToken(teamId);
      setPhase("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [teamId, t]);

  async function makeLink() {
    setPhase("working");
    const res = await rotateFeedAction({ teamId });
    if (!res.ok) {
      toast.error(t("errorGeneric"));
      setPhase("ready");
      return;
    }
    rememberFeedToken(teamId, res.data.token);
    setToken(res.data.token);
    setStatus((s) => (s ? { ...s, createdAt: res.data.createdAt, tokenValid: true } : s));
    setConfirm(null);
    setPhase("ready");
    if (status?.createdAt) toast.success(t("rotated"));
  }

  async function stopSharing() {
    setPhase("working");
    const res = await revokeFeedAction({ teamId });
    if (!res.ok) {
      toast.error(t("errorGeneric"));
      setPhase("ready");
      return;
    }
    forgetFeedToken(teamId);
    setToken(null);
    setStatus((s) => (s ? { ...s, createdAt: null, tokenValid: false } : s));
    setConfirm(null);
    setPhase("ready");
    toast.success(t("revoked"));
  }

  const url = token && origin ? feedUrl(origin, token, view) : null;
  const calName = status ? t("calendarName", { team: status.teamName }) : "";

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success(t("copied"));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  const providers = url
    ? [
        { key: "apple", href: webcalUrl(url), icon: <Apple aria-hidden /> },
        { key: "google", href: googleSubscribeUrl(url), icon: <CalendarPlus aria-hidden /> },
        {
          key: "outlook",
          href: outlookSubscribeUrl(url, calName, false),
          icon: <CalendarPlus aria-hidden />,
        },
      ]
    : [];

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("description", { team: status?.teamName ?? "" })}</DialogDescription>
      </DialogHeader>

      <p className="flex items-start gap-2 rounded-lg bg-primary-soft px-3 py-2.5 text-sm text-primary-soft-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("trust")}</span>
      </p>

      {phase === "loading" ? (
        <p className="text-sm text-muted-foreground" role="status">
          {t("making")}
        </p>
      ) : !token ? (
        <div className="grid gap-3">
          {status?.createdAt ? (
            <p className="text-sm text-muted-foreground">{t("otherDevice")}</p>
          ) : null}
          <Button onClick={makeLink} loading={phase === "working"}>
            <KeyRound aria-hidden />
            {status?.createdAt ? t("newLink") : t("makeLink")}
          </Button>
        </div>
      ) : (
        <div className="grid gap-4">
          <div
            role="group"
            aria-label={t("viewLabel")}
            className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
          >
            {(["mine", "team"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "press rounded-md px-3 py-1.5 text-sm font-medium",
                  view === v
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v === "mine" ? t("viewMine") : t("viewTeam")}
              </button>
            ))}
          </div>
          {view === "team" ? (
            <p className="-mt-2 text-xs text-muted-foreground">{t("viewHint")}</p>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-3">
            {providers.map((p) => (
              <Button
                key={p.key}
                asChild
                variant="outline"
                className="h-auto flex-col gap-0.5 py-3"
              >
                <a
                  href={p.href}
                  target={p.key === "apple" ? undefined : "_blank"}
                  rel="noopener noreferrer"
                >
                  {p.icon}
                  <span>{t(p.key as "apple" | "google" | "outlook")}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {t(`${p.key as "apple" | "google" | "outlook"}Hint`)}
                  </span>
                </a>
              </Button>
            ))}
          </div>
          <a
            href={outlookSubscribeUrl(url ?? "", calName, true)}
            target="_blank"
            rel="noopener noreferrer"
            className="-mt-2 text-xs text-primary underline-offset-4 hover:underline"
          >
            {t("outlookWork")}
          </a>

          <p className="text-sm text-muted-foreground">{t("timing")}</p>

          <div className="grid gap-1.5">
            <label htmlFor="export-feed-link" className="text-xs font-medium text-muted-foreground">
              {t("linkLabel")}
            </label>
            <div className="flex gap-2">
              <input
                id="export-feed-link"
                readOnly
                value={url ?? ""}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-lg border bg-card px-3 font-mono text-xs"
              />
              <Button variant="secondary" onClick={copy}>
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {t("copyLink")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("linkWarning")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
            {status?.createdAt ? (
              <span>
                {t("madeOn", { date: format.dateTime(new Date(status.createdAt), "full") })}
              </span>
            ) : null}
            {confirm ? (
              <span className="flex flex-wrap items-center gap-2">
                <span>{confirm === "rotate" ? t("newLinkConfirm") : t("revokeConfirm")}</span>
                <Button
                  size="sm"
                  variant={confirm === "revoke" ? "destructive" : "primary"}
                  loading={phase === "working"}
                  onClick={confirm === "rotate" ? makeLink : stopSharing}
                >
                  {confirm === "rotate" ? t("newLink") : t("revoke")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                  {t("cancel")}
                </Button>
              </span>
            ) : (
              <span className="ml-auto flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setConfirm("rotate")}>
                  <RefreshCw aria-hidden />
                  {t("newLink")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm("revoke")}>
                  <Link2Off aria-hidden />
                  {t("revoke")}
                </Button>
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );
}
