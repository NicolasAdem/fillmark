"use client";

import { useFormatter, useNow } from "next-intl";
import * as React from "react";

/** "2 hours ago". Rendered after mount so server and browser never disagree about "now". */
export function RelativeTime({ at, fallback }: { at: string; fallback: string }) {
  const format = useFormatter();
  // false on the server and during hydration, true afterwards.
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const now = useNow({ updateInterval: 60_000 });
  return (
    <time dateTime={at} suppressHydrationWarning>
      {mounted ? format.relativeTime(new Date(at), now) : fallback}
    </time>
  );
}
