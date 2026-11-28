"use client";

import {
  CalendarDays,
  ChartColumn,
  CircleCheckBig,
  House,
  type LucideIcon,
  Paintbrush,
  SlidersHorizontal,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const ITEMS: Array<{
  key: "home" | "availability" | "rules" | "schedule" | "stats" | "review";
  path: string;
  icon: LucideIcon;
}> = [
  { key: "home", path: "", icon: House },
  { key: "availability", path: "/availability", icon: Paintbrush },
  { key: "rules", path: "/rules", icon: SlidersHorizontal },
  { key: "schedule", path: "/schedule", icon: CalendarDays },
  { key: "stats", path: "/stats", icon: ChartColumn },
  { key: "review", path: "/review", icon: CircleCheckBig },
];

function useActive(teamId: string) {
  const pathname = usePathname();
  const base = `/t/${teamId}`;
  return (path: string) =>
    path === ""
      ? pathname === base
      : pathname === base + path || pathname.startsWith(`${base + path}/`);
}

/** Desktop: tabs under the header with a sliding underline. */
export function TeamTabs({ teamId }: { teamId: string }) {
  const t = useTranslations("nav");
  const isActive = useActive(teamId);
  return (
    <nav aria-label={t("label")} className="hidden md:block">
      <ul className="-mb-px flex gap-1">
        {ITEMS.map(({ key, path, icon: Icon }) => {
          const active = isActive(path);
          return (
            <li key={key} className="relative">
              <Link
                href={`/t/${teamId}${path}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors",
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {t(key)}
              </Link>
              {active ? (
                <motion.span
                  layoutId="team-tab-underline"
                  className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary"
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Phones: thumb-reachable bottom tab bar. */
export function TeamBottomBar({ teamId }: { teamId: string }) {
  const t = useTranslations("nav");
  const isActive = useActive(teamId);
  return (
    <nav
      aria-label={t("label")}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="grid grid-cols-6">
        {ITEMS.map(({ key, path, icon: Icon }) => {
          const active = isActive(path);
          return (
            <li key={key}>
              <Link
                href={`/t/${teamId}${path}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 press flex-col items-center justify-center gap-1 text-[10px] font-medium",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-5" aria-hidden strokeWidth={active ? 2.25 : 1.75} />
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
