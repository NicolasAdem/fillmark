import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { dreamTeamRequest } from "@/lib/solver/fixtures";
import { resetRateLimit } from "@/lib/solver/rate-limit";
import type { SolveRequest } from "@/lib/types";
import { POST } from "./route";

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new NextRequest("http://localhost/api/solve", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", ...headers },
    }),
  );
}

function january(): SolveRequest {
  const req = dreamTeamRequest();
  req.days = req.days.filter((d) => d.date < "2027-02-01");
  for (const m of req.members) {
    req.availability[m.id] = Object.fromEntries(
      Object.entries(req.availability[m.id]!).filter(([d]) => d < "2027-02-01"),
    );
  }
  return req;
}

describe("POST /api/solve", () => {
  beforeEach(() => {
    resetRateLimit();
    delete process.env.SOLVER_URL;
  });

  it("solves a valid request", async () => {
    const res = await post(january());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; assignments: Record<string, string[]> };
    expect(body.status).toBe("optimal");
    expect(Object.keys(body.assignments)).toHaveLength(31);
  });

  it("rejects bad JSON and schema errors with 400 and a clear message", async () => {
    const bad = await post("{not json");
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({
      error: "invalid_request",
      message: "Body must be JSON.",
    });

    const req = january() as unknown as { days: Array<{ required: unknown }> };
    req.days[0]!.required = "one";
    const res = await post(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; message: string; issues: unknown[] };
    expect(body.error).toBe("invalid_request");
    expect(body.message).toBe(
      "The request doesn't match the solve contract: /days/0/required must be integer.",
    );
    expect(body.issues.length).toBeGreaterThan(0);
  });

  it("allows one solve per team per 10 seconds", async () => {
    const first = await post(january(), { "x-fillmark-team": "team-1" });
    expect(first.status).toBe(200);
    const second = await post(january(), { "x-fillmark-team": "team-1" });
    expect(second.status).toBe(429);
    expect(Number(second.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await second.json()).toMatchObject({ error: "rate_limited" });
    // Another team is not blocked.
    const other = await post(january(), { "x-fillmark-team": "team-2" });
    expect(other.status).toBe(200);
  });

  it("keys the limit on the team's members when no team id is sent", async () => {
    expect((await post(january())).status).toBe(200);
    expect((await post(january())).status).toBe(429);
  });
});
