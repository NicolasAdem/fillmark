import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp, LIMIT, MemoryLimiter, takeLimit } from "./limits";

describe("MemoryLimiter", () => {
  it("allows max per window, then says how long to wait", () => {
    const m = new MemoryLimiter();
    const limit = { bucket: "t", max: 2, windowSeconds: 60 };
    expect(m.take(limit, "a", 0)).toBe(0);
    expect(m.take(limit, "A", 1000)).toBe(0); // keys are case-insensitive
    expect(m.take(limit, "a", 2000)).toBe(58);
    expect(m.take(limit, "b", 2000)).toBe(0);
    expect(m.take(limit, "a", 60_001)).toBe(0);
  });
});

describe("takeLimit", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("does nothing in local mode unless asked to use memory", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    for (let i = 0; i < 10; i++) expect(await takeLimit(LIMIT.loginEmail, "x@y.zz")).toBe(0);
    const results = [];
    for (let i = 0; i < 6; i++) {
      results.push(await takeLimit(LIMIT.waitlistIp, "203.0.113.9", { memoryInLocalMode: true }));
    }
    expect(results.slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
    expect(results[5]).toBeGreaterThan(0);
  });

  it("never lumps unknown addresses into one bucket", async () => {
    for (let i = 0; i < 8; i++) {
      expect(await takeLimit(LIMIT.waitlistIp, "unknown", { memoryInLocalMode: true })).toBe(0);
    }
  });

  it("has the launch limits", () => {
    expect(LIMIT.loginEmail).toMatchObject({ max: 5, windowSeconds: 3600 });
    expect(LIMIT.teamIp).toMatchObject({ max: 10, windowSeconds: 86_400 });
    expect(LIMIT.solveTeam).toMatchObject({ max: 1, windowSeconds: 10 });
  });
});

describe("clientIp", () => {
  it("takes the first forwarded address", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe(
      "198.51.100.1",
    );
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
