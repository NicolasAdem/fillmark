/**
 * Magic-link landing: /auth/confirm?token_hash=…&type=magiclink&next=/t/…
 * The Supabase/Resend email links here. A GET must NOT spend the one-time token: hospital
 * mail scanners pre-click every link. So we only redirect to an interstitial page whose
 * "Continue" button does the verification.
 */
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/data/auth";

export const runtime = "nodejs";

export function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const to = new URL("/auth/continue", origin);
  const tokenHash = searchParams.get("token_hash");
  if (tokenHash) to.searchParams.set("token_hash", tokenHash);
  to.searchParams.set("type", searchParams.get("type") ?? "email");
  to.searchParams.set("next", safeNext(searchParams.get("next")));
  return NextResponse.redirect(to);
}
