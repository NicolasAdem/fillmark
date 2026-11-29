/**
 * Dev-only: one email template rendered with its sample props. `?format=text` shows the
 * plain-text version. 404 on a real deployment, whatever else is set.
 */
import { createElement } from "react";
import { NextResponse, type NextRequest } from "next/server";
import { renderEmail } from "@/lib/email/render";
import { EMAIL_TEMPLATES } from "@/lib/email/registry";
import { devToolsAllowed } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, ctx: { params: Promise<{ name: string }> }) {
  if (!devToolsAllowed()) return new NextResponse(null, { status: 404 });
  const { name } = await ctx.params;
  const entry = EMAIL_TEMPLATES.find((e) => e.name === name);
  if (!entry) return new NextResponse(null, { status: 404 });

  const { html, text } = await renderEmail(
    createElement(entry.Component as React.ComponentType<object>, entry.props as object),
  );
  const asText = request.nextUrl.searchParams.get("format") === "text";
  return new NextResponse(asText ? text : html, {
    headers: {
      "content-type": `${asText ? "text/plain" : "text/html"}; charset=utf-8`,
      "x-email-subject": encodeURIComponent(entry.subject),
      "cache-control": "no-store",
    },
  });
}
