"use client";

import Link from "next/link";
import { useEffect } from "react";
import { reportClientError } from "@/components/ui/error-reporter";
import messages from "@/messages/en.json";
import "./globals.css";

/**
 * Last line of defence: the root layout itself failed, so there are no providers here.
 * Copy comes straight from messages/en.json (errors namespace).
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error, error.digest ? { digest: error.digest } : {});
  }, [error]);
  const t = messages.errors;
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-background px-4 font-sans text-foreground">
        <main className="flex max-w-md flex-col items-center gap-3 text-center">
          <h1 className="text-xl font-semibold tracking-tight">{t.genericTitle}</h1>
          <p className="text-sm text-pretty text-muted-foreground">{t.genericBody}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={reset}
              className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              {messages.common.retry}
            </button>
            <Link
              href="/"
              className="inline-flex h-10 items-center rounded-lg border px-4 text-sm font-medium"
            >
              {messages.shell.backToHome}
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
