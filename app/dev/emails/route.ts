/**
 * Dev-only email index: every template with its subject, as HTML or plain text.
 * 404 on a real deployment (production build, APP_URL not localhost), whatever else is set.
 */
import { NextResponse } from "next/server";
import { EMAIL_TEMPLATES } from "@/lib/email/registry";
import { devToolsAllowed } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function GET() {
  if (!devToolsAllowed()) return new NextResponse(null, { status: 404 });
  const rows = EMAIL_TEMPLATES.map(
    (e) =>
      `<li><strong>${esc(e.name)}</strong> <span>${esc(e.subject)}</span> ` +
      `<a href="/dev/emails/${e.name}">html</a> <a href="/dev/emails/${e.name}?format=text">text</a></li>`,
  ).join("");
  const html = `<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark">
<title>Email previews</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px}li{margin:8px 0}span{color:#777;margin:0 8px}</style>
<h1>Email previews</h1><ul>${rows}</ul>`;
  return new NextResponse(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
