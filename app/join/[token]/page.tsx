import { CalendarX2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { JoinCard } from "@/components/team/join-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";
import { getStore } from "@/lib/data/store";
import { looksLikeToken } from "@/lib/tokens";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("join");
  return { title: t("pageTitle"), robots: { index: false } };
}

// The invite is looked up, never consumed, on a plain page view (see JoinCard).
export const dynamic = "force-dynamic";

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getTranslations("join");
  const store = getStore();
  const [invite, user] = await Promise.all([
    looksLikeToken(token) ? store.invitePreview(token) : null,
    store.getUser(),
  ]);

  // Already joined and signed in as that person: straight to the team.
  if (invite?.alreadyJoined && user?.email === invite.memberEmail.toLowerCase()) {
    redirect(`/t/${invite.teamId}`);
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-planner px-4">
      <Logo />
      {invite && !(invite.alreadyJoined && user?.email !== invite.memberEmail.toLowerCase()) ? (
        <JoinCard token={token} invite={invite} signedInAs={user?.email ?? null} />
      ) : (
        <Card className="w-full max-w-sm">
          <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <CalendarX2 className="size-6" aria-hidden />
            </span>
            <div className="flex flex-col gap-1">
              <h1 className="text-xl font-semibold tracking-tight">
                {invite ? t("claimedTitle") : t("missingTitle")}
              </h1>
              <p className="text-sm text-pretty text-muted-foreground">
                {invite ? t("claimedBody") : t("missingBody")}
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href="/auth/login">{t("signIn")}</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
