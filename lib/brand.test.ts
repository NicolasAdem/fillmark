import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PERSON_COLORS } from "@/lib/types";
import { initials, nextPersonColor, PERSON_PALETTE, teamInitials } from "./brand";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe("person palette", () => {
  it("has 8 distinct colours", () => {
    expect(Object.keys(PERSON_PALETTE)).toEqual([...PERSON_COLORS]);
    expect(new Set(Object.values(PERSON_PALETTE).map((p) => p.fill)).size).toBe(8);
  });

  it.each(Object.entries(PERSON_PALETTE))("%s initials meet WCAG AA", (_name, { fill, ink }) => {
    expect(contrast(fill, ink)).toBeGreaterThanOrEqual(4.5);
  });

  it("hands out the least-used colour", () => {
    expect(nextPersonColor([])).toBe("indigo");
    expect(nextPersonColor(["indigo", "sky"])).toBe("teal");
    expect(nextPersonColor([...PERSON_COLORS, "indigo"])).toBe("sky");
  });
});

describe("initials", () => {
  it("handles one, two and many names", () => {
    expect(initials("anna")).toBe("A");
    expect(initials("Anna Lee")).toBe("AL");
    expect(initials("Anna-Maria de la Cruz")).toBe("AC");
    expect(initials("  ")).toBe("?");
  });

  it("stays unique within a team", () => {
    expect(teamInitials(["Ben", "Bea", "Anna"])).toEqual(["Ben", "Bea", "A"]);
    expect(teamInitials(["Ben Ho", "Bo Li"])).toEqual(["BH", "BL"]);
  });
});

/* State colours (app/globals.css): white ink on the Unavailable fill must meet AA. */

function oklchLuminance(L: number, C: number, h: number) {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const r = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

describe("state colours", () => {
  const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8");
  const tokens = (name: string) =>
    [
      ...css.matchAll(new RegExp(`--${name}:\\s*oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\)`, "g")),
    ].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])] as const);
  const ratio = (x: readonly number[], y: readonly number[]) => {
    const [hi, lo] = [
      oklchLuminance(x[0]!, x[1]!, x[2]!),
      oklchLuminance(y[0]!, y[1]!, y[2]!),
    ].sort((p, q) => q - p) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };

  it("Unavailable meets AA with white and with its ink, light and dark", () => {
    const fills = tokens("state-u");
    const inks = tokens("state-u-ink");
    expect(fills).toHaveLength(2);
    expect(inks).toHaveLength(2);
    fills.forEach((fill, i) => {
      expect(ratio(fill, [1, 0, 0])).toBeGreaterThanOrEqual(4.5);
      expect(ratio(fill, inks[i]!)).toBeGreaterThanOrEqual(4.5);
    });
  });
});
