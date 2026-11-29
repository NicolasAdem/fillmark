import { Check, Minus, Plus, X } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

const frame = "relative h-44 w-full overflow-hidden rounded-xl border bg-planner p-4";

/** Step 1: a few rule cards. Decorative: the step text carries the meaning. */
export async function RulesIllustration() {
  const t = await getTranslations("marketing.steps.ill");
  return (
    <div aria-hidden className={frame}>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between rounded-lg border bg-card px-3 py-2 text-sm shadow-xs">
          <span>{t("ruleOne")}</span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Minus className="size-3.5" />
            <span className="tabular w-3 text-center font-mono text-foreground">1</span>
            <Plus className="size-3.5" />
          </span>
        </div>
        <div className="flex items-center justify-between rounded-lg border bg-card px-3 py-2 text-sm shadow-xs">
          <span>{t("ruleTwo")}</span>
          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary-soft-foreground">
            ±1
          </span>
        </div>
        <div className="flex items-center justify-between rounded-lg border bg-card px-3 py-2 text-sm shadow-xs">
          <span>{t("ruleThree")}</span>
          <span className="flex h-5 w-9 items-center justify-end rounded-full bg-primary p-0.5">
            <span className="size-4 rounded-full bg-primary-foreground" />
          </span>
        </div>
      </div>
    </div>
  );
}

const MONTH_CELLS: Array<null | "u" | "pw" | "pn"> = [
  null,
  null,
  "pw",
  null,
  null,
  null,
  null,
  null,
  "u",
  "u",
  "u",
  "u",
  null,
  null,
  null,
  null,
  null,
  "pn",
  null,
  "pw",
  null,
  "u",
  "u",
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  "pn",
  null,
  null,
  null,
  null,
];

/** Step 2: a month with a few days painted. */
export async function PaintIllustration() {
  const t = await getTranslations("marketing.steps.ill");
  return (
    <div aria-hidden className={frame}>
      <p className="mb-2 text-xs font-medium text-muted-foreground">{t("paintMonth")}</p>
      <div className="grid grid-cols-7 gap-1">
        {MONTH_CELLS.map((s, i) => (
          <span
            key={i}
            className={cn(
              "grid aspect-[1.25] place-items-center rounded-[5px] border bg-card",
              s === "u" && "border-transparent bg-state-u text-state-u-ink",
              s === "pw" && "border-transparent bg-state-pw text-white",
              s === "pn" && "border-transparent bg-hatch",
            )}
          >
            {s === "u" ? <X className="size-3" strokeWidth={3.5} /> : null}
            {s === "pw" ? <Check className="size-3" strokeWidth={3.5} /> : null}
          </span>
        ))}
      </div>
    </div>
  );
}

const CONFETTI = [
  ["left-[12%] top-[16%]", "bg-person-sand", "rotate-12 w-2 h-3"],
  ["left-[30%] top-[8%]", "bg-primary", "-rotate-12 w-1.5 h-3"],
  ["left-[52%] top-[14%]", "bg-person-rose", "rotate-45 w-2 h-2"],
  ["left-[72%] top-[8%]", "bg-person-teal", "rotate-6 w-2 h-3"],
  ["left-[88%] top-[20%]", "bg-person-sky", "-rotate-45 w-2 h-2"],
  ["left-[8%] top-[54%]", "bg-person-teal", "-rotate-12 w-2 h-3"],
  ["left-[92%] top-[56%]", "bg-person-sand", "rotate-12 w-1.5 h-3"],
] as const;

/** Step 3: everyone approves, confetti. */
export async function ApproveIllustration() {
  const t = await getTranslations("marketing.steps.ill");
  return (
    <div aria-hidden className={cn(frame, "grid place-items-center")}>
      {CONFETTI.map(([pos, colour, shape], i) => (
        <span key={i} className={cn("absolute rounded-[2px]", pos, colour, shape)} />
      ))}
      <div className="flex flex-col items-center gap-3">
        <div className="flex -space-x-2">
          <Avatar person={{ name: "Anna", color: "indigo" }} done ring size="md" />
          <Avatar person={{ name: "Ben", color: "teal" }} done ring size="md" />
          <Avatar person={{ name: "Chloé", color: "rose" }} done ring size="md" />
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-state-pw-soft px-3 py-1 text-xs font-semibold text-state-pw-ink">
          <Check className="size-3.5" strokeWidth={3.5} />
          {t("approveDone")}
        </span>
      </div>
    </div>
  );
}
