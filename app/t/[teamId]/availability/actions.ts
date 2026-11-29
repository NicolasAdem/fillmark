"use server";

/**
 * The painter's writes. Both go through the team data layer (lib/data), so they work the
 * same with Supabase (RLS: your own rows only) and with the in-memory local store. The demo
 * team never calls these: its paint stays in the browser tab.
 */
import { revalidatePath } from "next/cache";
import { noteAvailabilityUpdate, parseAvailabilityDiff } from "@/lib/data/availability";
import { DbError, fail, type ActionResult } from "@/lib/data/result";
import { getStore } from "@/lib/data/store";
import { DEMO_TEAM_ID } from "@/lib/fixtures/dream-team";

async function self(teamId: string, memberId: string) {
  if (teamId === DEMO_TEAM_ID) throw new DbError("invalid_input", "demo is read-only");
  const store = getStore(teamId);
  const [me, team] = await Promise.all([store.currentMember(teamId), store.getTeam(teamId)]);
  if (!me || !team || me.id !== memberId) throw new DbError("not_a_member");
  return { store, team };
}

/** Autosave: write the painter's diff (states to set, dates back to Available). */
export async function saveAvailabilityAction(input: {
  teamId: string;
  memberId: string;
  diff: unknown;
}): Promise<ActionResult> {
  try {
    const { store, team } = await self(input.teamId, input.memberId);
    const diff = parseAvailabilityDiff(input.diff, team.year);
    if (!diff.upserts.length && !diff.deletes.length) return { ok: true };
    await store.saveAvailability(input.memberId, diff);
    await noteAvailabilityUpdate(
      store,
      input.teamId,
      input.memberId,
      diff.upserts.length + diff.deletes.length,
    );
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** "Homework done" (or take it back). Returns the stored timestamp. */
export async function submitHomeworkAction(input: {
  teamId: string;
  memberId: string;
  done: boolean;
}): Promise<ActionResult<{ submittedAt: string | null }>> {
  try {
    const { store } = await self(input.teamId, input.memberId);
    const at = input.done ? new Date().toISOString() : null;
    await store.setSubmitted(input.memberId, at);
    revalidatePath(`/t/${input.teamId}`, "layout");
    return { ok: true, data: { submittedAt: at } };
  } catch (err) {
    return fail(err);
  }
}
