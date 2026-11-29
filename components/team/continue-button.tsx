"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { continueWithLinkAction } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";

/** Spends the magic-link token. Only ever runs from a click, never from a page load. */
export function ContinueButton({
  tokenHash,
  type,
  next,
}: {
  tokenHash: string;
  type: string;
  next: string;
}) {
  const t = useTranslations("team.continue");
  const te = useTranslations("team");
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <Button
        size="lg"
        className="w-full"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const res = await continueWithLinkAction({ tokenHash, type });
          if (res.ok) {
            router.push(next);
            router.refresh();
            return;
          }
          setBusy(false);
          setError(te(`errors.${res.error}`));
        }}
      >
        {t("button")} <ArrowRight aria-hidden />
      </Button>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error} {t("tryCode")}
        </p>
      ) : null}
    </div>
  );
}
