/**
 * GET /api/feed/:token.ics — the calendar subscription feed.
 *
 *   /api/feed/<token>.ics              "My shifts" (default)
 *   /api/feed/<token>.ics?view=team    "Whole team"
 *
 * One secret token per member, stored hashed; revoking or rotating it makes the old URL a 404.
 * Calendar apps send no session, so everything is decided by the token. Only the latest
 * APPROVED schedule is ever rendered, and the whole year is emitted every time so removed
 * shifts disappear from subscribers' calendars.
 */
import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { buildIcs } from "@/lib/export/ics";
import { emptyExportInput } from "@/lib/export/input";
import { loadFeed } from "@/lib/export/load";
import { looksLikeToken } from "@/lib/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Calendar apps poll on their own clock (Apple ~hourly, Google ~daily); 15 minutes is plenty. */
const CACHE_CONTROL = "private, max-age=900, must-revalidate";

const notFound = () =>
  new Response("Not found", {
    status: 404,
    headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
  });

export async function GET(request: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const clean = token.replace(/\.ics$/i, "");
  if (!looksLikeToken(clean)) return notFound();

  const feed = await loadFeed(clean);
  if (!feed.ok) return notFound();

  const view = request.nextUrl.searchParams.get("view") === "team" ? "team" : "member";
  const input = feed.input ?? emptyExportInput(feed.team, serverEnv.appUrl());
  const body = buildIcs(input, {
    scope: view === "team" ? { kind: "team" } : { kind: "member", memberId: feed.memberId },
  });

  const etag = `"${createHash("sha1").update(body).digest("base64url")}"`;
  const headers: Record<string, string> = {
    "content-type": "text/calendar; charset=utf-8",
    "content-disposition": 'inline; filename="fillmark.ics"',
    "cache-control": CACHE_CONTROL,
    etag,
    "x-robots-tag": "noindex, nofollow",
    "referrer-policy": "no-referrer",
  };
  if (feed.input) headers["last-modified"] = new Date(feed.input.createdAt).toUTCString();

  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(body, { headers });
}
