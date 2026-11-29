/**
 * Dev-only email index: every template with its subject, as HTML or plain text.
 * 404 whenever Supabase is configured, so a real deployment never exposes it.
 */
import { NextResponse } from "next/server";
import { EMAIL_TEMPLATES } from "@/lib/email/registry";
import { isSupabaseConfigured } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function GET() {
  if (isSupabaseConfigured()) return new NextResponse(null, { status: 404 });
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
