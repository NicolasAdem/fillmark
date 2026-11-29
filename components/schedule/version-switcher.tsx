import Link from "next/link";
import { useTranslations } from "next-intl";
import { Chip } from "@/components/ui/chip";
import { formatDate } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";
import type { VersionInfo } from "./types";

/** v1 · v2 · v3 with dates and status. The newest version has the plain URL; older ones `?v=N`. */
export function VersionSwitcher({
  teamId,
  path = "schedule",
  versions,
  current,
  country,
  className,
}: {
  teamId: string;
  /** Which page the links go to. */
  path?: "schedule" | "stats";
  /** Newest first. */
  versions: VersionInfo[];
  current: number;
  country: string;
  className?: string;
}) {
  const t = useTranslations("schedule.versions");
  const newest = versions[0]?.version;
  return (
    <nav
      aria-label={t("label")}
      className={cn("-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}
    >
      <ul className="flex gap-2" data-testid="version-switcher">
        {versions.map((v) => {
          const active = v.version === current;
          const label = !v.reviewable ? t("status.unreviewable") : t(`status.${v.status}`);
          return (
            <li key={v.id}>
              <Link
                href={
                  v.version === newest
                    ? `/t/${teamId}/${path}`
                    : `/t/${teamId}/${path}?v=${v.version}`
                }
                scroll={false}
                aria-current={active ? "page" : undefined}
                data-testid={`version-${v.version}`}
                className={cn(
                  "flex min-w-32 flex-col gap-1 rounded-xl border px-3.5 py-2.5 transition-colors",
                  active
                    ? "border-primary bg-primary-soft text-primary-soft-foreground"
                    : "bg-card hover:bg-accent",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{t("name", { version: v.version })}</span>
                  <Chip
                    size="sm"
                    variant={
                      !v.reviewable
                        ? "danger"
                        : v.status === "approved"
                          ? "success"
                          : v.status === "rejected"
                            ? "warning"
                            : "neutral"
                    }
                  >
                    {label}
                  </Chip>
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDate(v.createdAt.slice(0, 10), "short", country)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
