"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import * as React from "react";
import { Button } from "./button";

const ORDER = ["system", "light", "dark"] as const;
const ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

const noopSubscribe = () => () => {};

/** Cycles system -> light -> dark. */
export function ThemeToggle() {
  const t = useTranslations("theme");
  const { theme, setTheme } = useTheme();
  // false during SSR/hydration, true after: avoids a theme icon mismatch.
  const mounted = React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

  const current = (mounted ? (theme as (typeof ORDER)[number]) : "system") ?? "system";
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]!;
  const Icon = ICONS[current] ?? Monitor;
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`${t("label")}: ${t(current)}`}
      title={`${t("label")}: ${t(current)}`}
      onClick={() => setTheme(next)}
    >
      <Icon />
    </Button>
  );
}
