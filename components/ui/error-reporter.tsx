"use client";

import { useEffect } from "react";

/** Send one browser error to our own tunnel (/api/client-errors). Never throws. */
export function reportClientError(error: unknown, extra: { digest?: string } = {}) {
  try {
    const e = error instanceof Error ? error : new Error(String(error));
    const body = JSON.stringify({
      name: e.name,
      message: e.message,
      stack: e.stack,
      url: window.location.pathname + window.location.search,
      ...extra,
    }).slice(0, 15_000);
    if (
      !navigator.sendBeacon?.("/api/client-errors", new Blob([body], { type: "application/json" }))
    ) {
      void fetch("/api/client-errors", { method: "POST", body, keepalive: true });
    }
  } catch {
    // Reporting must never break the page.
  }
}

/** Mounted once in the root layout: uncaught errors and rejections go to the tunnel. */
export function ErrorReporter() {
  useEffect(() => {
    let sent = 0;
    const onError = (e: ErrorEvent) => {
      if (sent++ < 5) reportClientError(e.error ?? e.message);
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      if (sent++ < 5) reportClientError(e.reason);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
