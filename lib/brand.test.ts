import { describe, expect, it } from "vitest";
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
