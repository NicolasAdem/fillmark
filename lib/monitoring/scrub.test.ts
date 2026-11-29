import { describe, expect, it } from "vitest";
import { scrubText, scrubUrl } from "./scrub";

describe("scrubText", () => {
  it("removes emails, codes, tokens and keys", () => {
    const raw =
      "Failed for anna@example.com code 482913 at /join/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde " +
      "with Bearer abc.def.ghi and sb_secret_1234567890abcdef and re_12345678_abcdefgh";
    const out = scrubText(raw);
    expect(out).not.toMatch(/anna@|482913|AbCdEf|sb_secret_1234|re_12345678|abc\.def/);
    expect(out).toContain("[email]");
    expect(out).toContain("/join/[token]");
    expect(out).toContain("Bearer [redacted]");
  });

  it("redacts ids unless asked to keep them", () => {
    const id = "3e4d9ba4-3685-4af9-b618-ebe8a1ecbf45";
    expect(scrubText(`team ${id}`)).toBe("team [id]");
    expect(scrubText(`team ${id}`, { keepIds: true })).toBe(`team ${id}`);
  });
});

describe("scrubUrl", () => {
  it("keeps the path, drops the origin and secret query values", () => {
    expect(scrubUrl("https://fillmark.ai/auth/confirm?token_hash=abc123&type=magiclink")).toBe(
      "/auth/confirm?token_hash=[redacted]&type=magiclink",
    );
    expect(scrubUrl("https://fillmark.ai/api/feed/AbCdEfGhIjKlMnOpQrStUvWx.ics")).toBe(
      "/api/feed/[token].ics",
    );
  });
});
