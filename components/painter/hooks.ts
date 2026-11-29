"use client";

import * as React from "react";
import { todayISO } from "@/lib/dates";
import type { ISODate } from "@/lib/types";

/** Media query as state. False on the server and during hydration. */
export function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

const noopSubscribe = () => () => {};

/** Today (UTC), only after hydration so server and client markup match. */
export function useToday(override?: ISODate): ISODate | null {
  const client = React.useSyncExternalStore(
    noopSubscribe,
    () => todayISO(),
    () => null,
  );
  return override ?? client;
}

/** localStorage that never throws (private mode, blocked storage). */
export const safeStorage = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
    } catch {
      // Storage is a convenience here, never a requirement.
    }
  },
};

/** Keep the latest value in a ref, for event handlers registered once. */
export function useLatest<T>(value: T) {
  const ref = React.useRef(value);
  React.useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Apple keyboards say ⌘, everyone else Ctrl. False on the server. */
export function useIsMac(): boolean {
  return React.useSyncExternalStore(
    noopSubscribe,
    () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent),
    () => false,
  );
}
