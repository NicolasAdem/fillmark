"use server";

import { looksLikeToken } from "@/lib/tokens";
import { fail, type ActionResult } from "@/lib/data/result";
import { getStore } from "@/lib/data/store";
import { sendLoginCode } from "@/lib/data/auth";

/**
 * Send the sign-in code to the address the invite was made for, never to an address the
 * browser supplies: the invite token is the only input.
 */
export async function sendInviteCodeAction(input: {
  token: string;
  timezone?: string;
}): Promise<ActionResult<{ email: string; localCode?: string }>> {
  try {
    if (!looksLikeToken(input.token)) return { ok: false, error: "invite_not_found" };
    const preview = await getStore().invitePreview(input.token);
    if (!preview) return { ok: false, error: "invite_not_found" };
    const sent = await sendLoginCode({
      email: preview.memberEmail,
      next: `/join/${input.token}`,
      name: preview.memberName,
      timezone: input.timezone,
    });
    return { ok: true, data: { email: preview.memberEmail, ...sent } };
  } catch (err) {
    return fail(err);
  }
}

export async function acceptInviteAction(token: string): Promise<ActionResult<{ teamId: string }>> {
  try {
    if (!looksLikeToken(token)) return { ok: false, error: "invite_not_found" };
    const teamId = await getStore().acceptInvite(token);
    return { ok: true, data: { teamId } };
  } catch (err) {
    return fail(err);
  }
}
