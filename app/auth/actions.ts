"use server";

import type { EmailOtpType } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import {
  looksLikeEmail,
  normalizeEmail,
  safeNext,
  sendLoginCode,
  signOut,
  verifyLinkToken,
  verifyLoginCode,
} from "@/lib/data/auth";
import { fail, type ActionResult } from "@/lib/data/result";
import { getStore } from "@/lib/data/store";

export async function sendCodeAction(input: {
  email: string;
  next: string;
  name?: string;
  timezone?: string;
}): Promise<ActionResult<{ localCode?: string }>> {
  try {
    if (!looksLikeEmail(normalizeEmail(input.email))) return { ok: false, error: "invalid_input" };
    const data = await sendLoginCode({ ...input, next: safeNext(input.next) });
    return { ok: true, data };
  } catch (err) {
    return fail(err);
  }
}

export async function verifyCodeAction(input: {
  email: string;
  code: string;
}): Promise<ActionResult> {
  try {
    await verifyLoginCode(input.email, input.code);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function continueWithLinkAction(input: {
  tokenHash: string;
  type: string;
}): Promise<ActionResult> {
  try {
    await verifyLinkToken(input.tokenHash, input.type as EmailOtpType);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Who is signed in right now (the wizard and join page use it to skip the code step). */
export async function sessionEmailAction(): Promise<string | null> {
  const user = await getStore().getUser();
  return user?.email ?? null;
}

export async function signOutAction(): Promise<void> {
  await signOut();
}

export async function isLocalModeAction(): Promise<boolean> {
  return !isSupabaseConfigured();
}
