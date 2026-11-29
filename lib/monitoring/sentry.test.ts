import { describe, expect, it } from "vitest";
import { buildEnvelope, parseDsn } from "./sentry";

describe("sentry", () => {
  it("parses a DSN into the envelope endpoint", () => {
    expect(parseDsn("https://abc123@o42.ingest.de.sentry.io/4507")).toEqual({
      endpoint: "https://o42.ingest.de.sentry.io/api/4507/envelope/",
      publicKey: "abc123",
    });
    expect(parseDsn("")).toBeNull();
    expect(parseDsn("not a url")).toBeNull();
  });

  it("builds a scrubbed envelope with no user data", () => {
    const err = new Error("Invite to ben@example.com failed with code 123456");
    const body = buildEnvelope(err, {
      route: "/join/[token]",
      url: "https://fillmark.ai/join/AbCdEfGhIjKlMnOpQrStUvWxYz012345?email=ben@example.com",
      method: "GET",
    });
    const [header, item, event] = body
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(header.event_id).toMatch(/^[0-9a-f]{32}$/);
    expect(item).toEqual({ type: "event" });
    expect(event.exception.values[0].value).toBe("Invite to [email] failed with code [code]");
    expect(event.request.url).toBe("/join/[token]?email=[redacted]");
    expect(event.user).toEqual({ ip_address: null });
    expect(body).not.toContain("ben@example.com");
  });
});
