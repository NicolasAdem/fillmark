/**
 * POST /api/client-errors — the browser's error tunnel. Same origin (so the CSP stays
 * 'self' and no DSN ships to the browser), small, rate limited per IP, scrubbed, then
 * forwarded to Sentry when SENTRY_DSN is set. Otherwise it's a no-op.
 */
import { NextResponse, type NextRequest } from "next/server";
import { clientIp, MemoryLimiter } from "@/lib/limits";
import { captureException } from "@/lib/monitoring/sentry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = new MemoryLimiter();
const LIMIT = { bucket: "client_errors", max: 20, windowSeconds: 60 };

export async function POST(request: NextRequest) {
  if (!process.env.SENTRY_DSN) return new NextResponse(null, { status: 204 });
  if (limiter.take(LIMIT, clientIp(request.headers)))
    return new NextResponse(null, { status: 429 });
  const text = await request.text();
  if (text.length > 16_000) return new NextResponse(null, { status: 413 });
  let body: { message?: unknown; stack?: unknown; name?: unknown; url?: unknown; digest?: unknown };
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const err = new Error(typeof body.message === "string" ? body.message : "Browser error");
  err.name = typeof body.name === "string" ? body.name.slice(0, 80) : "Error";
  if (typeof body.stack === "string") err.stack = body.stack;
  await captureException(err, {
    platform: "javascript",
    url: typeof body.url === "string" ? body.url : undefined,
    tags: typeof body.digest === "string" ? { digest: body.digest.slice(0, 40) } : {},
  });
  return new NextResponse(null, { status: 204 });
}
