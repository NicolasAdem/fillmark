/**
 * GET /api/feed/print/:teamId — the year on one landscape page, ready to print. A standalone
 * HTML document (no app shell), so what you see is what the printer gets.
 */
import type { NextRequest } from "next/server";
import { loadExport } from "@/lib/export/load";
import { buildPrintHtml } from "@/lib/export/print";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await ctx.params;
  const loaded = await loadExport(teamId);
  if (!loaded.ok) {
    const notFound = loaded.reason === "not_found";
    return new Response(notFound ? "Not found" : "This schedule is not approved yet.", {
      status: notFound ? 404 : 409,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return new Response(buildPrintHtml(loaded.input, { sample: loaded.sample }), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
