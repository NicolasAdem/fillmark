"use client";

import { Download, LifeBuoy, LogOut, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { deleteAccountAction, signOutAction } from "@/app/auth/actions";
import { restoreTeamAction } from "@/app/t/[teamId]/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, TextInput } from "@/components/ui/fields";
import { toast } from "@/components/ui/toast";

export function UndoDeleteButton({ teamId, teamName }: { teamId: string; teamName: string }) {
  const t = useTranslations("account");
  const te = useTranslations("team");
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        const res = await restoreTeamAction({ teamId });
        setBusy(false);
        if (!res.ok) return toast.error(te(`errors.${res.error}`));
        toast.success(t("restored", { team: teamName }));
        router.refresh();
      }}
    >
      <Undo2 aria-hidden /> {t("undo")}
    </Button>
  );
}

/** Your account: download your data, sign out, delete the account (type your email). */
export function AccountPanel({ email }: { email: string }) {
  const t = useTranslations("account");
  const te = useTranslations("team");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const remove = async () => {
    if (typed.trim().toLowerCase() !== email) return setError(t("deleteMismatch"));
    setBusy(true);
    const res = await deleteAccountAction({ confirmEmail: typed });
    setBusy(false);
    if (!res.ok) return setError(te(`errors.${res.error}`));
    toast(t("deleted"));
    router.push("/");
    router.refresh();
  };

  return (
    <Card className="flex flex-col divide-y divide-hairline" data-testid="account-panel">
      <div className="flex flex-col gap-1 p-5">
        <h2 className="text-lg font-semibold tracking-tight">{t("accountTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("signedInAs", { email })}</p>
      </div>
      <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-pretty text-muted-foreground">{t("downloadBody")}</p>
        <Button asChild variant="outline">
          <a href="/api/me/export" download>
            <Download aria-hidden /> {t("download")}
          </a>
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3 p-5">
        <Button
          variant="outline"
          onClick={async () => {
            await signOutAction();
            router.push("/");
            router.refresh();
          }}
        >
          <LogOut aria-hidden /> {t("signOut")}
        </Button>
        <Link
          href="/help"
          className="inline-flex min-w-0 flex-1 items-start gap-2 rounded-lg text-sm text-pretty text-muted-foreground hover:text-foreground"
        >
          <LifeBuoy className="mt-0.5 size-4 shrink-0" aria-hidden /> {t("help")}
        </Link>
      </div>
      <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <div className="flex flex-1 flex-col gap-1">
          <p className="text-[15px] font-medium">{t("deleteTitle")}</p>
          <p className="text-sm text-pretty text-muted-foreground">{t("deleteBody")}</p>
        </div>
        <Button
          variant="outline"
          className="text-destructive"
          onClick={() => {
            setTyped("");
            setError(null);
            setOpen(true);
          }}
        >
          <Trash2 aria-hidden /> {t("deleteButton")}
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={tc("close")}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void remove();
            }}
          >
            <DialogHeader>
              <DialogTitle>{t("deleteConfirmTitle")}</DialogTitle>
              <DialogDescription>{t("deleteConfirmBody")}</DialogDescription>
            </DialogHeader>
            <Field label={t("deleteConfirmLabel")} error={error}>
              {(p) => (
                <TextInput
                  {...p}
                  type="email"
                  autoComplete="off"
                  value={typed}
                  placeholder={email}
                  onChange={(e) => setTyped(e.target.value)}
                  data-testid="delete-account-email"
                />
              )}
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                {tc("cancel")}
              </Button>
              <Button type="submit" variant="destructive" loading={busy}>
                {t("deleteConfirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
