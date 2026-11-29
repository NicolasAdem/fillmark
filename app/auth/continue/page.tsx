import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ContinueButton } from "@/components/team/continue-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";
import { safeNext } from "@/lib/data/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("team.continue");
  return { title: t("title"), robots: { index: false } };
}

export const dynamic = "force-dynamic";

/** Magic-link interstitial: the link is spent by the button, not by opening this page. */
export default async function ContinuePage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string; next?: string }>;
}) {
  const { token_hash, type, next } = await searchParams;
  const t = await getTranslations("team.continue");
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-planner px-4">
      <Logo />
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col items-center gap-5 py-8 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
            <ShieldCheck className="size-6" aria-hidden />
          </span>
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
            <p className="text-sm text-pretty text-muted-foreground">{t("body")}</p>
          </div>
          {token_hash ? (
            <ContinueButton
              tokenHash={token_hash}
              type={type ?? "email"}
              next={safeNext(next, "/me")}
            />
          ) : (
            <Button asChild variant="outline">
              <Link href="/auth/login">{t("missing")}</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
