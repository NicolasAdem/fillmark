import { Check } from "lucide-react";
import * as React from "react";
import { initials as toInitials, PERSON_PALETTE } from "@/lib/brand";
import type { PersonColor } from "@/lib/types";
import { cn } from "@/lib/utils";

const sizes = {
  xs: "size-5 text-[9px]",
  sm: "size-7 text-[11px]",
  md: "size-9 text-[13px]",
  lg: "size-12 text-base",
} as const;
export type AvatarSize = keyof typeof sizes;

export interface AvatarPerson {
  id?: string;
  name: string;
  color: PersonColor;
  /** Override computed initials (use lib/brand teamInitials to keep them unique). */
  initials?: string;
}

export interface AvatarProps extends React.ComponentProps<"span"> {
  person: AvatarPerson;
  size?: AvatarSize;
  /** Small check badge: homework done. */
  done?: boolean;
  /** Ring in the canvas colour, for stacks. */
  ring?: boolean;
}

/** Initials chip in the person's colour. Colour is never the only cue: initials always show. */
export function Avatar({ person, size = "md", done, ring, className, ...props }: AvatarProps) {
  const palette = PERSON_PALETTE[person.color];
  return (
    <span
      role="img"
      aria-label={person.name}
      title={person.name}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight select-none",
        sizes[size],
        ring && "ring-2 ring-background",
        className,
      )}
      style={{ backgroundColor: palette.fill, color: palette.ink }}
      {...props}
    >
      <span aria-hidden>{person.initials ?? toInitials(person.name)}</span>
      {done ? (
        <span
          aria-hidden
          className="absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full bg-success text-white ring-2 ring-background"
        >
          <Check className="size-2.5" strokeWidth={3.5} />
        </span>
      ) : null}
    </span>
  );
}

export interface AvatarStackProps extends React.ComponentProps<"div"> {
  people: Array<AvatarPerson & { done?: boolean }>;
  max?: number;
  size?: AvatarSize;
}

/** A row of avatars with a "+N" overflow chip. Not overlapped, so homework ticks stay readable. */
export function AvatarStack({
  people,
  max = 5,
  size = "sm",
  className,
  ...props
}: AvatarStackProps) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <div className={cn("flex items-center gap-1", className)} {...props}>
      {shown.map((p, i) => (
        <Avatar key={p.id ?? `${p.name}-${i}`} person={p} size={size} done={p.done} />
      ))}
      {rest > 0 ? (
        <span
          className={cn(
            "inline-flex items-center justify-center rounded-full bg-muted font-medium text-muted-foreground",
            sizes[size],
          )}
          title={people
            .slice(max)
            .map((p) => p.name)
            .join(", ")}
        >
          +{rest}
        </span>
      ) : null}
    </div>
  );
}
