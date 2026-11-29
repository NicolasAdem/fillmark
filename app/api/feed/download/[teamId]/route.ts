/**
 * GET /api/feed/download/:teamId?format=xlsx|csv|ics — one-off downloads for the signed-in
 * person. The .ics here is a snapshot of THEIR shifts: it never updates (use the feed for
 * that). Only approved schedules are exported.
 */
import type { NextRequest } from "next/server";
import { buildCsv } from "@/lib/export/csv";
import { buildXlsx } from "@/lib/export/excel";
import { exportFileName } from "@/lib/export/filenames";
import { buildIcs } from "@/lib/export/ics";
import { loadExport } from "@/lib/export/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function plain(status: number, text: string) {
  return new Response(text, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function GET(request: NextRequest, ctx: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await ctx.params;
  const format = request.nextUrl.searchParams.get("format");
  if (format !== "xlsx" && format !== "csv" && format !== "ics")
    return plain(400, "Unknown format");

  const loaded = await loadExport(teamId);
  if (!loaded.ok) {
    return loaded.reason === "not_found"
      ? plain(404, "Not found")
      : plain(409, "This schedule is not approved yet.");
  }
  const { input, me } = loaded;

  const send = (body: BodyInit, type: string, name: string) =>
    new Response(body, {
      headers: {
        "content-type": type,
        "content-disposition": `attachment; filename="${name}"`,
        "cache-control": "private, no-store",
      },
    });

  if (format === "xlsx") {
    return send(new Uint8Array(await buildXlsx(input)), XLSX, exportFileName(input, "xlsx"));
  }
  if (format === "csv") {
    return send(buildCsv(input), "text/csv; charset=utf-8", exportFileName(input, "csv"));
  }
  if (!me) return plain(403, "Sign in to download your shifts.");
  const mine = input.members.find((m) => m.id === me.id);
  return send(
    buildIcs(input, { scope: { kind: "member", memberId: me.id }, snapshot: true }),
    "text/calendar; charset=utf-8",
    exportFileName(input, "ics", `${mine?.name ?? "my"} snapshot`),
  );
}
