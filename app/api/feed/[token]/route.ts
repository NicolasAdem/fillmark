/**
 * GET /api/feed/:token — .ics calendar subscription feed (STUB).
 *
 * Owner: exports agent. Look up `hashToken(token)` in calendar_feeds (revoked_at is null)
 * with the service-role client, load the team's latest approved schedule and render the
 * member's shifts (lib/export). Calendar apps poll this; keep it fast and cacheable.
 */
import type { NextRequest } from "next/server";
import { looksLikeToken } from "@/lib/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const clean = token.replace(/\.ics$/, "");
  if (!looksLikeToken(clean)) return new Response("Not found", { status: 404 });

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Fillmark//Schedule//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Fillmark",
    "END:VCALENDAR",
    "",
  ].join("\r\n");

  return new Response(ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "private, max-age=300",
    },
  });
}
