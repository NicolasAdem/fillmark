"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { sendCodeAction } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { isEmail } from "@/lib/data/invitees";
import { Field, TextInput } from "@/components/ui/fields";
import { SignInPanel } from "./sign-in-panel";

/** Email -> 6-digit code. For anyone who already has a team and just needs back in. */
export function LoginForm({ next }: { next: string }) {
  const t = useTranslations("team.login");
  const te = useTranslations("team");
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [localCode, setLocalCode] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  if (sentTo) {
    return (
      <SignInPanel
        email={sentTo}
        next={next}
        localCode={localCode}
        onSignedIn={() => {
          router.push(next);
          router.refresh();
        }}
      />
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const value = email.trim().toLowerCase();
        if (!isEmail(value)) return setError(t("emailError"));
        setBusy(true);
        setError(null);
        const res = await sendCodeAction({
          email: value,
          next,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        setBusy(false);
        if (!res.ok) return setError(te(`errors.${res.error}`));
        setLocalCode(res.data.localCode ?? null);
        setSentTo(value);
      }}
    >
      <Field label={t("email")} error={error}>
        {(p) => (
          <TextInput
            {...p}
            type="email"
            autoFocus
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        )}
      </Field>
      <Button type="submit" size="lg" loading={busy}>
        {t("send")} <ArrowRight aria-hidden />
      </Button>
    </form>
  );
}
