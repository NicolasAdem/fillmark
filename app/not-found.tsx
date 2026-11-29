import { CalendarX2 } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default async function NotFound() {
  const t = await getTranslations();
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg items-center px-4">
      <EmptyState
        className="w-full"
        icon={<CalendarX2 />}
        title={t("errors.notFoundTitle")}
        description={t("errors.notFoundBody")}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/me">{t("errors.myTeams")}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/">{t("errors.backHome")}</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/help">{t("errors.help")}</Link>
            </Button>
          </div>
        }
      />
    </main>
  );
}
