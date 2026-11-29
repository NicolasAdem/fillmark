/**
 * Passwordless sign-in for the team area. Server-only.
 *
 * Supabase mode: an admin-minted magic link gives us both the link token and the 6-digit
 * code, which we send ourselves (so the email is the one Agent 5 designs). The link points
 * at /auth/confirm, which shows a "Continue" interstitial before it spends the token, so
 * mail scanners that pre-click links can't use it up. The code works as the fallback.
 *
 * Local mode (no Supabase): sign-in is simulated with a cookie and the fixed code below.
 */
import "server-only";
import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { serverEnv } from "@/lib/env";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendLoginCodeMail } from "./mail";
import { DbError } from "./result";
import { LOCAL_USER_COOKIE } from "./store-local";

export const LOCAL_LOGIN_CODE = "123456";
const RESEND_AFTER_MS = 30_000;

const g = globalThis as unknown as { __fillmarkLoginSent?: Map<string, number> };
const lastSent = (g.__fillmarkLoginSent ??= new Map());

/** Only same-origin relative paths: blocks open redirects like //evil.com. */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")
    ? next
    : fallback;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function looksLikeEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
}

export async function sendLoginCode(input: {
  email: string;
  next: string;
  name?: string;
  timezone?: string;
}): Promise<{ localCode?: string }> {
  const email = normalizeEmail(input.email);
  if (!looksLikeEmail(email)) throw new DbError("invalid_input");

  if (!isSupabaseConfigured()) {
    console.info(`[auth:local] sign-in code for ${email} is ${LOCAL_LOGIN_CODE}`);
    return { localCode: LOCAL_LOGIN_CODE };
  }

  const now = Date.now();
  if (now - (lastSent.get(email) ?? 0) < RESEND_AFTER_MS) throw new DbError("too_soon");
  lastSent.set(email, now);

  const { data, error } = await createSupabaseAdminClient().auth.admin.generateLink({
    type: "magiclink",
    email,
    options: {
      data: {
        ...(input.name ? { full_name: input.name } : {}),
        ...(input.timezone ? { timezone: input.timezone } : {}),
      },
    },
  });
  if (error || !data.properties) {
    lastSent.delete(email);
    throw new DbError("unknown", error?.message);
  }
  const { email_otp: code, hashed_token: tokenHash } = data.properties;
  const link = `${serverEnv.appUrl()}/auth/confirm?token_hash=${encodeURIComponent(
    tokenHash,
  )}&type=magiclink&next=${encodeURIComponent(safeNext(input.next))}`;
  const sent = await sendLoginCodeMail({ to: email, code, link });
  if (!sent) {
    lastSent.delete(email);
    throw new DbError("unknown", "email_failed");
  }
  return {};
}

export async function verifyLoginCode(emailRaw: string, code: string): Promise<void> {
  const email = normalizeEmail(emailRaw);
  const token = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(token)) throw new DbError("code_wrong");

  if (!isSupabaseConfigured()) {
    if (token !== LOCAL_LOGIN_CODE) throw new DbError("code_wrong");
    (await cookies()).set(LOCAL_USER_COOKIE, email, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return;
  }

  const supabase = await createSupabaseServerClient();
  for (const type of ["email", "magiclink"] as const) {
    const { error } = await supabase.auth.verifyOtp({ email, token, type });
    if (!error) return;
  }
  throw new DbError("code_wrong");
}

/** Spend a magic-link token (called from the interstitial's button, never from a GET). */
export async function verifyLinkToken(tokenHash: string, type: EmailOtpType): Promise<void> {
  if (!isSupabaseConfigured()) throw new DbError("code_wrong");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) throw new DbError("code_wrong", error.message);
}

export async function signOut(): Promise<void> {
  if (!isSupabaseConfigured()) {
    (await cookies()).delete(LOCAL_USER_COOKIE);
    return;
  }
  await (await createSupabaseServerClient()).auth.signOut();
}
