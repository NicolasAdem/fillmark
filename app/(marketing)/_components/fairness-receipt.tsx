import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Avatar } from "@/components/ui/avatar";
import type { PersonColor } from "@/lib/types";

const PEOPLE: Array<{ name: string; color: PersonColor }> = [
  { name: "Anna", color: "indigo" },
  { name: "Ben", color: "teal" },
  { name: "Chloé", color: "rose" },
];

/** Illustrative numbers for a 2027 sample team: 365 days, 104 weekend days, 9 holidays. */
const ROWS = [
  { key: "rowTotal", values: [122, 122, 121], target: "target" },
  { key: "rowWeekends", values: [35, 35, 34], target: "target" },
  { key: "rowHolidays", values: [3, 3, 3], target: "target" },
  { key: "rowRest", values: [1, 1, 1], target: "targetRest" },
] as const;

/** A static example of the receipt every schedule comes with. */
export async function FairnessReceipt() {
  const t = await getTranslations("marketing.fairness.receipt");
  return (
    <figure className="relative w-full max-w-md" aria-label={t("title")}>
      <div className="rounded-t-2xl border border-b-0 bg-card p-5 shadow-md sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-xs tracking-wide text-muted-foreground uppercase">
              {t("title")}
            </p>
            <p className="text-sm text-muted-foreground">{t("sample")}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-state-pw-soft px-3 py-1 text-sm font-semibold text-state-pw-ink">
            <span className="grid size-4 place-items-center rounded-full bg-state-pw text-white">
              <Check className="size-3" strokeWidth={4} />
            </span>
            {t("verdict")}
          </span>
        </div>

        <div className="mb-1 grid grid-cols-[1fr_repeat(3,2.75rem)_1.25rem] items-end gap-x-2 sm:grid-cols-[1fr_repeat(3,3rem)_1.25rem]">
          <span />
          {PEOPLE.map((p) => (
            <span key={p.name} className="justify-self-center">
              <Avatar person={p} size="xs" />
            </span>
          ))}
          <span />
        </div>
        <ul className="divide-y divide-hairline border-y border-hairline">
          {ROWS.map((r) => (
            <li
              key={r.key}
              className="grid grid-cols-[1fr_repeat(3,2.75rem)_1.25rem] items-center gap-x-2 py-3 sm:grid-cols-[1fr_repeat(3,3rem)_1.25rem]"
            >
              <span className="flex flex-col">
                <span className="text-sm font-medium">{t(r.key)}</span>
                <span className="text-xs text-muted-foreground">{t(r.target)}</span>
              </span>
              {r.values.map((v, i) => (
                <span key={i} className="tabular text-center font-mono text-sm">
                  {v}
                </span>
              ))}
              <span
                role="img"
                aria-label={t("ok")}
                className="grid size-5 place-items-center rounded-full bg-state-pw text-white"
              >
                <Check className="size-3.5" strokeWidth={4} />
              </span>
            </li>
          ))}
        </ul>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">{t("prefs")}</dt>
            <dd className="tabular font-mono text-lg font-semibold">{t("prefsValue")}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{t("hard")}</dt>
            <dd className="tabular font-mono text-lg font-semibold">{t("hardValue")}</dd>
          </div>
        </dl>
        <p className="mt-4 border-t border-dashed pt-3 text-center text-xs text-muted-foreground">
          {t("verdictNote")}
        </p>
      </div>
      {/* Torn receipt edge */}
      <div
        aria-hidden
        className="h-2.5 w-full text-card drop-shadow-[0_2px_1px_hsl(var(--shadow-color)/0.06)]"
        style={{
          background:
            "linear-gradient(-45deg, transparent 7px, currentColor 0) 0 0 / 14px 100%, linear-gradient(45deg, transparent 7px, currentColor 0) 0 0 / 14px 100%",
        }}
      />
    </figure>
  );
}
