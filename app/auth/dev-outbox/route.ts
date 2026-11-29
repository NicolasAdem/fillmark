/**
 * Local mode only: the emails Fillmark would have sent (invite and reminder links), newest
 * first. 404 whenever Supabase is configured, so a real deployment never exposes it.
 */
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { outbox } from "@/lib/data/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  if (isSupabaseConfigured()) return new NextResponse(null, { status: 404 });
  const to = request.nextUrl.searchParams.get("to")?.toLowerCase();
  const entries = outbox()
    .filter((e) => !to || e.to.toLowerCase() === to)
    .reverse();
  return NextResponse.json(entries, { headers: { "cache-control": "no-store" } });
}
