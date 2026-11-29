import { PERSON_PALETTE } from "@/lib/brand";
import type { PersonColor } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { ViewPerson } from "./types";

/** Inline style for a person's colour (fill + readable ink). */
export function personStyle(color: PersonColor): React.CSSProperties {
  const p = PERSON_PALETTE[color];
  return { backgroundColor: p.fill, color: p.ink };
}

/** Small square-ish initials tag: colour plus letters, so colour is never the only cue. */
export function InitialsTag({
  person,
  className,
}: {
  person: Pick<ViewPerson, "color" | "initials" | "name">;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[10px] leading-none font-semibold",
        className,
      )}
      style={personStyle(person.color)}
    >
      {person.initials}
    </span>
  );
}

export function peopleById(people: readonly ViewPerson[]): Map<string, ViewPerson> {
  return new Map(people.map((p) => [p.id, p]));
}
