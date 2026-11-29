"use client";

import { ArrowRight, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { signOutAction } from "@/app/auth/actions";
import { acceptInviteAction, sendInviteCodeAction } from "@/app/join/[token]/actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { InvitePreview } from "@/lib/data/types";
import { SignInPanel } from "./sign-in-panel";

/**
 * The invite interstitial. Opening the link only *shows* the invite; nothing is spent until
 * someone presses "Continue as Anna", so mail scanners that pre-click links change nothing.
 */
export function JoinCard({
  token,
  invite,
  signedInAs,
}: {
  token: string;
  invite: InvitePreview;
  /** The address currently signed in, if any. */
  signedInAs: string | null;
}) {
  const t = useTranslations("join");
  const te = useTranslations("team");
  const router = useRouter();
  const [phase, setPhase] = React.useState<"idle" | "code">("idle");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [localCode, setLocalCode] = React.useState<string | null>(null);

  const mismatch = !!signedInAs && signedInAs !== invite.memberEmail.toLowerCase();
  const person = { name: invite.memberName, color: invite.memberColor };

  const accept = async () => {
    setBusy(true);
    setError(null);
    const res = await acceptInviteAction(token);
    if (res.ok) {
      router.push(`/t/${res.data.teamId}/availability`);
      return;
    }
    setBusy(false);
    setError(te(`errors.${res.error}`));
  };

  const onContinue = async () => {
    if (signedInAs && !mismatch) return accept();
    setBusy(true);
    setError(null);
    const res = await sendInviteCodeAction({
      token,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    setBusy(false);
    if (!res.ok) {
      setError(te(`errors.${res.error}`));
      return;
    }
    setLocalCode(res.data.localCode ?? null);
    setPhase("code");
  };

  return (
    <Card className="w-full max-w-sm">
      <CardContent className="flex flex-col items-center gap-5 py-8 text-center">
        {phase === "code" ? (
          <SignInPanel
            email={invite.memberEmail}
            next={`/join/${token}`}
            name={invite.memberName}
            localCode={localCode}
            onSignedIn={accept}
          />
        ) : (
          <>
            <Avatar person={person} size="lg" />
            <div className="flex flex-col gap-1">
              <h1 className="text-xl font-semibold tracking-tight text-balance">
                {t("welcome", { name: invite.memberName })}
              </h1>
              <p className="text-sm text-pretty text-muted-foreground">
                {t("subtitle", { team: invite.teamName, year: invite.teamYear })}
              </p>
            </div>
            {mismatch ? (
              <div className="flex flex-col items-center gap-3">
                <p className="text-sm text-pretty text-muted-foreground" role="alert">
                  {t("wrongAccount", { invited: invite.memberEmail, current: signedInAs ?? "" })}
                </p>
                <Button
                  variant="outline"
                  onClick={async () => {
                    await signOutAction();
                    router.refresh();
                  }}
                >
                  <LogOut aria-hidden /> {t("switchAccount")}
                </Button>
              </div>
            ) : (
              <Button size="lg" className="w-full" loading={busy} onClick={() => void onContinue()}>
                {t("continueAs", { name: invite.memberName })} <ArrowRight aria-hidden />
              </Button>
            )}
            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
            <p className="text-xs text-subtle-foreground">
              {signedInAs && !mismatch
                ? t("signedIn", { email: invite.memberEmail })
                : t("codeNote", { email: invite.memberEmail })}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
