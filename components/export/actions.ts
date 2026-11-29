"use server";

import { DbError, fail, type ActionResult } from "@/lib/data/result";
import { getStore } from "@/lib/data/store";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";
import { hashToken, looksLikeToken } from "@/lib/tokens";

async function actor(teamId: string) {
  const store = getStore(teamId);
  const me = await store.currentMember(teamId);
  if (!me) throw new DbError("not_a_member");
  return { store, me };
}

export interface FeedStatus {
  teamName: string;
  /** When the active link was made; null = no link yet. */
  createdAt: string | null;
  /** The token the browser remembered is the live one (so its URL can be shown). */
  tokenValid: boolean;
  approved: boolean;
}

/**
 * Where does my calendar link stand? The raw token is never stored, so the browser may pass
 * the one it remembered and we only say whether it is still the live one.
 */
export async function feedStatusAction(input: {
  teamId: string;
  token?: string | null;
}): Promise<ActionResult<FeedStatus>> {
  try {
    const { store, me } = await actor(input.teamId);
    const [team, active, approved] = await Promise.all([
      store.getTeam(input.teamId),
      store.activeFeed(me.id),
      store.approvedSchedule(input.teamId),
    ]);
    if (!team) return { ok: false, error: "not_a_member" };
    let tokenValid = false;
    if (active && input.token && looksLikeToken(input.token)) {
      const bundle = await store.resolveFeed(hashToken(input.token));
      tokenValid = bundle?.memberId === me.id;
    }
    return {
      ok: true,
      data: {
        teamName: team.name,
        createdAt: active?.createdAt ?? null,
        tokenValid,
        approved: !!approved || input.teamId === DEMO_TEAM_ID,
      },
    };
  } catch (err) {
    return fail(err);
  }
}

/** Make (or replace) my calendar link. Revokes the old one. The token is returned once. */
export async function rotateFeedAction(input: {
  teamId: string;
}): Promise<ActionResult<{ token: string; createdAt: string }>> {
  try {
    const { store, me } = await actor(input.teamId);
    const token = await store.rotateFeedToken(me.id);
    return { ok: true, data: { token, createdAt: new Date().toISOString() } };
  } catch (err) {
    return fail(err);
  }
}

/** Switch my calendar link off: its URL answers 404 from now on. */
export async function revokeFeedAction(input: { teamId: string }): Promise<ActionResult> {
  try {
    const { store, me } = await actor(input.teamId);
    await store.revokeFeed(me.id);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
