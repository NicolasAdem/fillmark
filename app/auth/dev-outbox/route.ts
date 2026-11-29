/**
 * Local mode only: the emails Fillmark would have sent (invite and reminder links), newest
 * first. 404 on a real deployment (production build, APP_URL not localhost), whatever else is set.
 */
import { NextResponse, type NextRequest } from "next/server";
import { backendMode, devToolsAllowed } from "@/lib/env";
import { outbox } from "@/lib/data/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  if (!devToolsAllowed() || backendMode() !== "local")
    return new NextResponse(null, { status: 404 });
  const to = request.nextUrl.searchParams.get("to")?.toLowerCase();
  const entries = outbox()
    .filter((e) => !to || e.to.toLowerCase() === to)
    .reverse();
  return NextResponse.json(entries, { headers: { "cache-control": "no-store" } });
}
