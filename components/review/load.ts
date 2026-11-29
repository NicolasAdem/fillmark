import "server-only";
import { cache } from "react";
import { getStore } from "@/lib/data/store";

/** One round trip per request, shared by the team banner and the review page. */
export const loadVersions = cache(async (teamId: string) => getStore(teamId).listSchedules(teamId));
export const loadReviews = cache(async (teamId: string) => getStore(teamId).listReviews(teamId));
