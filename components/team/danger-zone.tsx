"use client";

import { LogOut, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { deleteTeamAction, leaveTeamAction } from "@/app/t/[teamId]/actions";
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

/** Team settings, bottom: leave the team, or delete it for everyone (with a 7-day Undo). */
export function DangerZone({
  teamId,
  teamName,
  undoUntil,
}: {
  teamId: string;
  teamName: string;
  /** Formatted last day of the Undo window if deleted today. */
  undoUntil: string;
}) {
  const t = useTranslations("team.lifecycle");
  const te = useTranslations("team");
  const tc = useTranslations("common");
  const router = useRouter();
  const [dialog, setDialog] = React.useState<"leave" | "delete" | null>(null);
  const [typed, setTyped] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const matches = typed.trim().toLowerCase() === teamName.trim().toLowerCase();

  const leave = async () => {
    setBusy(true);
    const res = await leaveTeamAction({ teamId });
    setBusy(false);
    if (!res.ok) return toast.error(te(`errors.${res.error}`));
    toast(t("left", { team: teamName }));
    router.push("/me");
    router.refresh();
  };

  const remove = async () => {
    if (!matches) return;
    setBusy(true);
    const res = await deleteTeamAction({ teamId, confirmName: typed });
    setBusy(false);
    if (!res.ok) return toast.error(te(`errors.${res.error}`));
    setDialog(null);
    toast(t("deleted", { team: teamName }));
    router.refresh();
  };

  return (
    <Card className="flex flex-col divide-y divide-hairline" data-testid="danger-zone">
      <h2 className="p-5 pb-3 text-lg font-semibold tracking-tight">{t("dangerTitle")}</h2>
      <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <div className="flex flex-1 flex-col gap-1">
          <p className="text-[15px] font-medium">{t("leaveTitle")}</p>
          <p className="text-sm text-pretty text-muted-foreground">{t("leaveBody")}</p>
        </div>
        <Button variant="outline" onClick={() => setDialog("leave")}>
          <LogOut aria-hidden /> {t("leaveButton")}
        </Button>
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
            setDialog("delete");
          }}
        >
          <Trash2 aria-hidden /> {t("deleteButton")}
        </Button>
      </div>

      <Dialog open={dialog === "leave"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent closeLabel={tc("close")}>
          <DialogHeader>
            <DialogTitle>{t("leaveConfirmTitle", { team: teamName })}</DialogTitle>
            <DialogDescription>{t("leaveConfirmBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              {tc("cancel")}
            </Button>
            <Button variant="destructive" loading={busy} onClick={() => void leave()}>
              {t("leaveConfirm", { team: teamName })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "delete"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent closeLabel={tc("close")}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void remove();
            }}
            className="flex flex-col gap-4"
          >
            <DialogHeader>
              <DialogTitle>{t("deleteConfirmTitle", { team: teamName })}</DialogTitle>
              <DialogDescription>{t("deleteConfirmBody", { date: undoUntil })}</DialogDescription>
            </DialogHeader>
            <Field label={t("deleteConfirmLabel")}>
              {(p) => (
                <TextInput
                  {...p}
                  value={typed}
                  placeholder={teamName}
                  autoComplete="off"
                  onChange={(e) => setTyped(e.target.value)}
                  data-testid="delete-confirm-name"
                />
              )}
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setDialog(null)}>
                {tc("cancel")}
              </Button>
              <Button type="submit" variant="destructive" loading={busy} disabled={!matches}>
                {t("deleteConfirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
