import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LoginForm } from "@/components/team/login-form";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";
import { safeNext } from "@/lib/data/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("team.login");
  return { title: t("title"), robots: { index: false } };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; auth?: string }>;
}) {
  const { next, auth } = await searchParams;
  const t = await getTranslations("team.login");
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-planner px-4">
      <Logo />
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col gap-5 py-8">
          <div className="flex flex-col gap-1 text-center">
            <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
            <p className="text-sm text-pretty text-muted-foreground">
              {auth === "link_expired" ? t("expired") : t("body")}
            </p>
          </div>
          <LoginForm next={safeNext(next, "/me")} />
        </CardContent>
      </Card>
    </div>
  );
}
