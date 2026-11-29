/**
 * GET /api/me/export — "Download my data": everything Fillmark stores about the signed-in
 * person, as a JSON file. Reads as that person (RLS applies); the schedule itself is in each
 * team's Excel export.
 */
import { NextResponse } from "next/server";
import { getStore } from "@/lib/data/store";
import { toErrorCode } from "@/lib/data/result";
import { todayISO } from "@/lib/dates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const store = getStore();
    const user = await store.getUser();
    if (!user) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
    const data = await store.exportMyData();
    const body = {
      exportedAt: new Date().toISOString(),
      about: "Everything Fillmark stores about you. Questions: hello@fillmark.ai",
      account: { email: user.email, id: user.id },
      ...(data && typeof data === "object" && !Array.isArray(data) ? data : { data }),
    };
    return new NextResponse(JSON.stringify(body, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="fillmark-my-data-${todayISO()}.json"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    const code = toErrorCode(err);
    return NextResponse.json({ error: code }, { status: code === "maintenance" ? 503 : 500 });
  }
}
