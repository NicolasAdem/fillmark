"use client";

import { CloudOff } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { reportClientError } from "@/components/ui/error-reporter";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations();
  useEffect(() => {
    console.error(error);
    reportClientError(error, error.digest ? { digest: error.digest } : {});
  }, [error]);
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-lg items-center px-4">
      <EmptyState
        className="w-full"
        icon={<CloudOff />}
        title={t("errors.genericTitle")}
        description={t("errors.genericBody")}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={reset}>{t("common.retry")}</Button>
            <Button asChild variant="outline">
              <Link href="/">{t("errors.backHome")}</Link>
            </Button>
          </div>
        }
      />
    </main>
  );
}
