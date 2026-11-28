import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";

// STUB. Owner: team agent. Real flow: rpc("invite_preview", { p_token }) -> "Continue as
// Anna" -> email OTP sign-in -> rpc("accept_invite") -> /t/<teamId>/availability.

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Join", robots: { index: false } };
}

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  await params;
  const t = await getTranslations("join");
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-planner px-4">
      <Logo />
      <Card className="w-full max-w-sm">
        <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
          <Avatar person={{ name: "Anna", color: "indigo" }} size="lg" />
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-tight">{t("title", { name: "Anna" })}</h1>
            <p className="text-sm text-muted-foreground">{t("subtitle", { team: "Dream Team" })}</p>
          </div>
          <Button className="w-full" disabled>
            {t("title", { name: "Anna" })}
          </Button>
          <p className="text-xs text-subtle-foreground">{t("placeholder")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
