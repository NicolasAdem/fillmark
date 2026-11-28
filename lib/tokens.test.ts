import { describe, expect, it } from "vitest";
import { hashToken, looksLikeToken, newToken, tokenMatches } from "./tokens";

describe("tokens", () => {
  it("hashes with sha256 hex (same as SQL public.hash_token)", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("mints url-safe tokens that round-trip", () => {
    const t = newToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(looksLikeToken(t)).toBe(true);
    expect(tokenMatches(t, hashToken(t))).toBe(true);
    expect(tokenMatches(t, hashToken("other"))).toBe(false);
  });
});
