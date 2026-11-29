"use client";

import * as React from "react";

/**
 * "Calm mode": no confetti, a gentle fade instead. A per-person, per-browser comfort
 * setting kept in localStorage (it must never break when storage is blocked).
 * `prefers-reduced-motion` is honoured on top of it, without needing the setting.
 */
const KEY = "fillmark:calm";
const EVENT = "fillmark:calm-change";

export function readCalm(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function writeCalm(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* blocked storage: the setting just lasts until reload */
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useCalmMode(): [boolean, (on: boolean) => void] {
  const calm = React.useSyncExternalStore(subscribe, readCalm, () => false);
  return [calm, writeCalm];
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** The celebration shows once per person and schedule (per browser). */
const seenKey = (scheduleId: string, memberId: string) =>
  `fillmark:celebrated:${scheduleId}:${memberId}`;

export function hasCelebrated(scheduleId: string, memberId: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(scheduleId, memberId)) === "1";
  } catch {
    return false;
  }
}

export function markCelebrated(scheduleId: string, memberId: string): void {
  try {
    window.localStorage.setItem(seenKey(scheduleId, memberId), "1");
  } catch {
    /* ignore */
  }
}
