/**
 * Passwordless sign-in for the team area. Server-only.
 *
 * Supabase mode: an admin-minted magic link gives us both the link token and the 6-digit
 * code, which we send ourselves (so the email is the one Agent 5 designs). The link points
 * at /auth/confirm, which shows a "Continue" interstitial before it spends the token, so
 * mail scanners that pre-click links can't use it up. The code works as the fallback.
 *
 * Local mode (no Supabase, never in production): sign-in is simulated with a cookie and the
 * fixed code below. In production without Supabase (`maintenance`) nothing signs in.
 *
 * Limits (v1.3, lib/limits.ts, persisted): 5 codes per address per hour, one per 30 s, 30
 * per IP per hour. After every sign-in, `claim_invites` joins the teams that invited you.
 */
import "server-only";
import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { backendMode, devToolsAllowed, serverEnv } from "@/lib/env";
import { LIMIT, takeLimit } from "@/lib/limits";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendLoginCodeMail } from "./mail";
import { DbError } from "./result";
import { getStore } from "./store";
import { LOCAL_USER_COOKIE } from "./store-local";

export const LOCAL_LOGIN_CODE = "123456";

/** Local mode only, and never on a real deployment, whatever the configuration says. */
function localSignIn(): boolean {
  return backendMode() === "local" && devToolsAllowed();
}

function requireBackend() {
  if (backendMode() === "maintenance") throw new DbError("maintenance");
}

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
  /** The caller's IP address (lib/limits.ts clientIp). */
  ip?: string;
}): Promise<{ localCode?: string }> {
  const email = normalizeEmail(input.email);
  if (!looksLikeEmail(email)) throw new DbError("invalid_input");
  requireBackend();

  if (localSignIn()) {
    console.info(`[auth:local] sign-in code for ${email} is ${LOCAL_LOGIN_CODE}`);
    return { localCode: LOCAL_LOGIN_CODE };
  }

  if (await takeLimit(LIMIT.loginResend, email)) throw new DbError("too_soon");
  if (await takeLimit(LIMIT.loginEmail, email)) throw new DbError("too_many_codes");
  if (input.ip && (await takeLimit(LIMIT.loginIp, input.ip))) throw new DbError("too_many_codes");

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
  if (error || !data.properties) throw new DbError("unknown", error?.message);
  const { email_otp: code, hashed_token: tokenHash } = data.properties;
  const link = `${serverEnv.appUrl()}/auth/confirm?token_hash=${encodeURIComponent(
    tokenHash,
  )}&type=magiclink&next=${encodeURIComponent(safeNext(input.next))}`;
  const sent = await sendLoginCodeMail({ to: email, code, link });
  if (!sent) throw new DbError("unknown", "email_failed");
  return {};
}

export async function verifyLoginCode(emailRaw: string, code: string): Promise<void> {
  const email = normalizeEmail(emailRaw);
  const token = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(token)) throw new DbError("code_wrong");
  requireBackend();

  if (localSignIn()) {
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
    if (!error) return claimAfterSignIn(supabase);
  }
  throw new DbError("code_wrong");
}

/** Join every team that invited this address (the session is on this client already). */
async function claimAfterSignIn(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>) {
  const { error } = await supabase.rpc("claim_invites");
  if (error) console.warn("[auth] claim_invites failed", error.message);
}

/** Spend a magic-link token (called from the interstitial's button, never from a GET). */
export async function verifyLinkToken(tokenHash: string, type: EmailOtpType): Promise<void> {
  requireBackend();
  if (backendMode() !== "supabase") throw new DbError("code_wrong");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) throw new DbError("code_wrong", error.message);
  await claimAfterSignIn(supabase);
}

export async function signOut(): Promise<void> {
  if (backendMode() === "maintenance") return;
  if (backendMode() === "local") {
    (await cookies()).delete(LOCAL_USER_COOKIE);
    return;
  }
  await (await createSupabaseServerClient()).auth.signOut();
}

/**
 * "Delete my account": leave every team (lib/data store, anonymising reviews and activity),
 * delete the sign-in itself, sign out. Safe to retry: each step is idempotent.
 */
export async function deleteAccount(): Promise<void> {
  requireBackend();
  const store = getStore();
  const user = await store.getUser();
  if (!user) throw new DbError("not_signed_in");
  await store.deleteMyAccountData();
  if (backendMode() === "supabase") {
    const { error } = await createSupabaseAdminClient().auth.admin.deleteUser(user.id);
    if (error && !/not.?found/i.test(error.message)) throw new DbError("unknown", error.message);
  }
  await signOut();
}
