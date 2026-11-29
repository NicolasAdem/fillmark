"use client";

import { Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { restoreTeamAction } from "@/app/t/[teamId]/actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

/** The "Undo" button on a deleted team's page. */
export function RestoreTeamButton({ teamId, teamName }: { teamId: string; teamName: string }) {
  const t = useTranslations("team.lifecycle");
  const te = useTranslations("team");
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  return (
    <div className="flex flex-col items-center gap-2 sm:flex-row">
      <Button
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
      <Button asChild variant="ghost">
        <Link href="/me">{t("toAccount")}</Link>
      </Button>
    </div>
  );
}
