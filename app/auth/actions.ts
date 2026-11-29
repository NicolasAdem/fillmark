"use server";

import type { EmailOtpType } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { backendMode } from "@/lib/env";
import { clientIp } from "@/lib/limits";
import {
  deleteAccount,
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
    const data = await sendLoginCode({
      ...input,
      next: safeNext(input.next),
      ip: clientIp(await headers()),
    });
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
  return backendMode() === "local";
}

/** "Delete my account": `confirmEmail` must be the signed-in address. */
export async function deleteAccountAction(input: { confirmEmail: string }): Promise<ActionResult> {
  try {
    const user = await getStore().getUser();
    if (!user) return { ok: false, error: "not_signed_in" };
    if (normalizeEmail(input.confirmEmail) !== user.email) {
      return { ok: false, error: "invalid_input" };
    }
    await deleteAccount();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
