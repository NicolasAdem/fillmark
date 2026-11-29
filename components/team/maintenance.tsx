import { Wrench } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";
import { backendMode } from "@/lib/env";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";

/**
 * "We're doing maintenance": shown instead of /new, /join, sign-in, "Your teams" and real
 * team pages when a production deployment has no (complete) Supabase config. Real teams
 * never run in memory in production; the sample team keeps working.
 */
export async function Maintenance() {
  const t = await getTranslations("maintenance");
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-planner px-4">
      <Logo />
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
            <Wrench className="size-6" aria-hidden />
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
            <p className="text-sm text-pretty text-muted-foreground">{t("body")}</p>
          </div>
          <p className="text-sm text-muted-foreground">{t("demo")}</p>
          <Button asChild variant="outline">
            <Link href={`/t/${DEMO_TEAM_ID}`}>{t("openDemo")}</Link>
          </Button>
          <p className="text-xs text-muted-foreground">{t("contact")}</p>
        </CardContent>
      </Card>
    </div>
  );
}

/** Render `children` unless real teams are unavailable (production without Supabase). */
export async function UnlessMaintenance({ children }: { children: React.ReactNode }) {
  if (backendMode() === "maintenance") return <Maintenance />;
  return <>{children}</>;
}
