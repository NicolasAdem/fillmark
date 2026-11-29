"use client";

import Link from "next/link";
import type * as React from "react";
import { type AnalyticsEvent, track } from "../_lib/analytics";

interface TrackedLinkProps extends React.ComponentProps<typeof Link> {
  event: AnalyticsEvent;
  /** Where on the page the link lives ("hero", "pricing", ...). */
  where: string;
}

/** A Next link that reports a click to analytics (if enabled). */
export function TrackedLink({ event, where, onClick, ...props }: TrackedLinkProps) {
  return (
    <Link
      {...props}
      onClick={(e) => {
        track(event, { where });
        onClick?.(e);
      }}
    />
  );
}
