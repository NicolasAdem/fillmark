"use client";

import { MailCheck } from "lucide-react";
import { unstable_OneTimePasswordField as OneTimeCode } from "radix-ui";
import { useTranslations } from "next-intl";
import * as React from "react";
import { sendCodeAction, verifyCodeAction } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** How long before "Send a new code" appears (matches the server's resend throttle). */
const RESEND_SECONDS = 30;

/**
 * "We sent a 6-digit code to …" with six boxes. Calls `onSignedIn` once the code checks
 * out. The same email also carries a magic link, which opens /auth/continue.
 */
export function SignInPanel({
  email,
  next,
  name,
  sendOnMount = false,
  localCode,
  onSignedIn,
  className,
}: {
  email: string;
  next: string;
  name?: string;
  /** Send a code as soon as the panel appears (login and join pages). */
  sendOnMount?: boolean;
  /** Local mode only: the simulated code, shown as a hint. */
  localCode?: string | null;
  onSignedIn: () => void | Promise<void>;
  className?: string;
}) {
  const t = useTranslations("team");
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [wait, setWait] = React.useState(sendOnMount ? 0 : RESEND_SECONDS);
  const [hint, setHint] = React.useState<string | null>(localCode ?? null);
  const sentOnce = React.useRef(false);

  const tz = React.useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);

  const send = React.useCallback(async () => {
    setError(null);
    const res = await sendCodeAction({ email, next, name, timezone: tz });
    if (res.ok) {
      setHint(res.data.localCode ?? null);
      setWait(RESEND_SECONDS);
    } else {
      setError(t(`errors.${res.error}`));
    }
  }, [email, next, name, tz, t]);

  React.useEffect(() => {
    if (sendOnMount && !sentOnce.current) {
      sentOnce.current = true;
      void send();
    }
  }, [sendOnMount, send]);

  React.useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(id);
  }, [wait]);

  const verify = async (code: string) => {
    setBusy(true);
    setError(null);
    const res = await verifyCodeAction({ email, code });
    if (res.ok) {
      await onSignedIn();
      return;
    }
    setBusy(false);
    setValue("");
    setError(t(`errors.${res.error}`));
  };

  return (
    <div className={cn("flex flex-col items-center gap-4 text-center", className)}>
      <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
        <MailCheck className="size-6" aria-hidden />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">{t("signIn.title")}</h2>
        <p className="text-sm text-pretty text-muted-foreground">{t("signIn.body", { email })}</p>
      </div>
      <OneTimeCode.Root
        value={value}
        onValueChange={setValue}
        autoSubmit
        onAutoSubmit={verify}
        disabled={busy}
        aria-label={t("signIn.codeLabel")}
        className="flex gap-2"
      >
        {Array.from({ length: 6 }, (_, i) => (
          <OneTimeCode.Input
            key={i}
            aria-label={t("signIn.digit", { n: i + 1 })}
            className="tabular size-12 rounded-lg border bg-background text-center text-xl font-semibold shadow-xs focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
          />
        ))}
        <OneTimeCode.HiddenInput />
      </OneTimeCode.Root>
      <p role="status" className={cn("min-h-5 text-sm", error && "text-destructive")}>
        {error}
      </p>
      {hint ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
          {t("signIn.localHint", { code: hint })}
        </p>
      ) : null}
      <Button variant="ghost" size="sm" disabled={wait > 0 || busy} onClick={() => void send()}>
        {wait > 0 ? t("signIn.resendIn", { seconds: wait }) : t("signIn.resend")}
      </Button>
    </div>
  );
}
