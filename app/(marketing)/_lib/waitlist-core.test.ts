import { describe, expect, it } from "vitest";
import { normaliseEmail, RateLimiter } from "./waitlist-core";

describe("normaliseEmail", () => {
  it("trims and lower-cases", () => {
    expect(normaliseEmail("  Anna@Clinic.ORG ")).toBe("anna@clinic.org");
  });
  it.each(["", "anna", "anna@", "a b@c.de", "anna@clinic", 42, null])("rejects %j", (v) => {
    expect(normaliseEmail(v)).toBeNull();
  });
  it("rejects absurdly long addresses", () => {
    expect(normaliseEmail(`${"a".repeat(250)}@b.co`)).toBeNull();
  });
});

describe("RateLimiter", () => {
  it("allows a few tries, then waits for the window", () => {
    const rl = new RateLimiter(3, 1000);
    expect([0, 1, 2, 3].map((i) => rl.allow("ip", i))).toEqual([true, true, true, false]);
    expect(rl.allow("other", 4)).toBe(true);
    expect(rl.allow("ip", 1200)).toBe(true);
  });
});
