/**
 * Brand data that code needs at runtime. Visual tokens live in app/globals.css; see
 * docs/BRAND.md.
 */
import { PERSON_COLORS, type PersonColor } from "@/lib/types";

/**
 * 8 colour-blind-safe person colours (Paul Tol's "muted" scheme). `ink` is the text colour
 * on top of the fill; contrast is unit-tested to WCAG AA (4.5:1). Colour is never the only
 * cue: person chips always show initials.
 */
export const PERSON_PALETTE: Record<PersonColor, { fill: string; ink: string }> = {
  indigo: { fill: "#332288", ink: "#ffffff" },
  sky: { fill: "#88CCEE", ink: "#0b1a2a" },
  teal: { fill: "#44AA99", ink: "#06201b" },
  forest: { fill: "#117733", ink: "#ffffff" },
  olive: { fill: "#999933", ink: "#14140a" },
  sand: { fill: "#DDCC77", ink: "#241c00" },
  rose: { fill: "#CC6677", ink: "#1f070c" },
  wine: { fill: "#882255", ink: "#ffffff" },
};

/** Next colour for a new member: the least-used one, in palette order. */
export function nextPersonColor(used: readonly PersonColor[]): PersonColor {
  const counts = new Map<PersonColor, number>(PERSON_COLORS.map((c) => [c, 0]));
  for (const c of used) counts.set(c, (counts.get(c) ?? 0) + 1);
  let best: PersonColor = PERSON_COLORS[0];
  for (const c of PERSON_COLORS) if ((counts.get(c) ?? 0) < (counts.get(best) ?? 0)) best = c;
  return best;
}

/** "Anna" -> "A", "Anna Lee" -> "AL", "anna-maria de la cruz" -> "AC". */
export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]!.charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1]!.charAt(0) : "";
  return (first + last).toLocaleUpperCase();
}

/**
 * Initials that stay unique within a team. On a clash, falls back to longer prefixes of the
 * first name: ["Ben", "Bea", "Anna"] -> ["Ben", "Bea", "A"]; ["Ben Ho", "Bo Li"] -> ["BH", "BL"].
 */
export function teamInitials(names: readonly string[]): string[] {
  const result = names.map(initials);
  for (let len = 2; len <= 4; len++) {
    const clashes = result.map((ini, i) => result.some((o, j) => j !== i && o === ini));
    if (!clashes.some(Boolean)) break;
    result.forEach((_, i) => {
      if (!clashes[i]) return;
      const first = names[i]!.trim().split(/\s+/)[0] ?? "";
      const prefix = first.slice(0, len);
      result[i] = prefix.charAt(0).toLocaleUpperCase() + prefix.slice(1).toLocaleLowerCase();
    });
  }
  return result;
}
