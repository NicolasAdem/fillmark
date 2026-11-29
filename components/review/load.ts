import "server-only";
import { cache } from "react";
import { getStore } from "@/lib/data/store";

/**
 * One round trip per request, shared by the team banner and the review page. The store
 * returns versions oldest first; review screens read them newest first.
 */
export const loadVersions = cache(async (teamId: string) =>
  [...(await getStore(teamId).listSchedules(teamId))].reverse(),
);
export const loadReviews = cache(async (teamId: string) => getStore(teamId).listReviews(teamId));
