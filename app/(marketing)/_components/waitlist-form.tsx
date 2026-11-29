"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { joinWaitlist } from "../actions";
import { track } from "../_lib/analytics";
import type { WaitlistState } from "../_lib/waitlist-core";

const initial: WaitlistState = { status: "idle" };

export function WaitlistForm() {
  const t = useTranslations("marketing.pricing.soon");
  const [state, action, pending] = React.useActionState(joinWaitlist, initial);

  React.useEffect(() => {
    if (state.status === "success") track("waitlist_signup", { where: "pricing" });
  }, [state]);

  if (state.status === "success") {
    return (
      <p role="status" className="rounded-lg bg-state-pw-soft px-3 py-2 text-sm text-state-pw-ink">
        {t("success")}
      </p>
    );
  }

  const message =
    state.status === "invalid"
      ? t("invalid")
      : state.status === "error"
        ? t("error")
        : state.status === "tooMany"
          ? t("tooMany")
          : null;

  return (
    <form action={action} className="flex flex-col gap-2" noValidate>
      <label htmlFor="waitlist-email" className="sr-only">
        {t("label")}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="waitlist-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          placeholder={t("placeholder")}
          aria-invalid={state.status === "invalid" || undefined}
          aria-describedby={message ? "waitlist-message" : undefined}
          className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base placeholder:text-muted-foreground sm:text-sm"
        />
        {/* Honeypot: hidden from people and assistive tech; bots fill it in. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <input name="company" tabIndex={-1} autoComplete="off" />
        </div>
        <Button type="submit" variant="outline" loading={pending}>
          {t("submit")}
        </Button>
      </div>
      <p
        id="waitlist-message"
        role={message ? "alert" : undefined}
        className="min-h-5 text-xs text-muted-foreground"
      >
        {message ?? t("privacy")}
      </p>
    </form>
  );
}
