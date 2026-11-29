"use client";

import { CalendarPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { planNextYearAction } from "@/app/t/[teamId]/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";

/** "Plan 2028" on an approved team: confirm, then land on the new year's home. */
export function PlanNextYear({ teamId, year }: { teamId: string; year: number }) {
  const t = useTranslations("team.lifecycle");
  const te = useTranslations("team");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const next = year + 1;

  const plan = async () => {
    setBusy(true);
    const res = await planNextYearAction({ teamId });
    setBusy(false);
    if (!res.ok) return toast.error(te(`errors.${res.error}`));
    setOpen(false);
    if (res.data.notEmailed.length) {
      toast.warning(t("plannedPartly", { year: next, names: res.data.notEmailed.join(", ") }));
    } else {
      toast.success(t("planned", { year: next }));
    }
    router.push(`/t/${res.data.teamId}`);
  };

  return (
    <>
      <Button variant="soft" onClick={() => setOpen(true)} data-testid="plan-next-year">
        <CalendarPlus aria-hidden /> {t("planNext", { year: next })}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={tc("close")}>
          <DialogHeader>
            <DialogTitle>{t("planNextTitle", { year: next })}</DialogTitle>
            <DialogDescription>{t("planNextBody", { year: next })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button loading={busy} onClick={() => void plan()}>
              {t("planNextConfirm", { year: next })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
