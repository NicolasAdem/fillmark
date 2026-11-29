"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getStore } from "@/lib/data/store";
import { applyReview, nudgeReviewer, type ReviewDone, type ReviewResult } from "./flow";

/** Approve, or request changes (reason + comment of at least 10 characters). */
export async function submitReviewAction(input: {
  teamId: string;
  decision: "approve" | "changes";
  reason?: string;
  comment?: string;
}): Promise<ReviewResult<ReviewDone>> {
  const { teamId, ...raw } = input;
  const result = await applyReview(getStore(teamId), teamId, raw, {
    schedule: (job) => after(job),
  });
  if (result.ok) revalidatePath(`/t/${teamId}`, "layout");
  return result;
}

export async function nudgeReviewerAction(input: {
  teamId: string;
  memberId: string;
}): Promise<ReviewResult<{ nextAt: number }>> {
  const result = await nudgeReviewer(getStore(input.teamId), input.teamId, input.memberId, {});
  if (result.ok) revalidatePath(`/t/${input.teamId}/review`);
  return result;
}
