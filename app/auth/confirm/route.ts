/**
 * Magic-link landing: /auth/confirm?token_hash=…&type=email&next=/t/…
 * The Supabase email template links here (see docs/DEPLOY.md). The 6-digit code path uses
 * supabase.auth.verifyOtp({ email, token, type: "email" }) on the client instead.
 */
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Only same-origin relative paths: blocks open redirects like //evil.com. */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")
    ? next
    : "/";
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = (searchParams.get("type") ?? "email") as EmailOtpType;
  const next = safeNext(searchParams.get("next"));

  if (tokenHash) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  const failed = new URL(next, origin);
  failed.searchParams.set("auth", "link_expired");
  return NextResponse.redirect(failed);
}
