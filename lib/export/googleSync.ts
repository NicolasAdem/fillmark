/**
 * Direct Google Calendar sync: NOT in v1. This file only fixes the shape of the v1.1 work so
 * the rest of the app can be written against it. Every function throws until it is built.
 *
 * Plan for v1.1
 * -------------
 * - OAuth scope: `https://www.googleapis.com/auth/calendar.app.created` ONLY. Fillmark can
 *   then create and edit calendars *it created*, and cannot read or touch anything else in
 *   the person's Google account. No `calendar` or `calendar.events` scopes, ever.
 * - Fillmark creates one secondary calendar per team ("Fillmark · Dream Team") and writes
 *   all-day events into it, reusing the ICS UIDs as `iCalUID` so a re-approved version
 *   patches events in place (and `sequence` = schedule version - 1).
 * - Removing the connection deletes that secondary calendar; the person's own events were
 *   never involved.
 * - Tokens are stored encrypted server-side (never in the browser); refresh happens inside a
 *   request (no background workers on Hostinger), e.g. when someone approves a version or
 *   opens the app.
 *
 * Until then the subscription feed (app/api/feed) is the supported way to get shifts into
 * Google Calendar.
 */
import type { ExportInput } from "./types";

export const GOOGLE_SYNC_SCOPE = "https://www.googleapis.com/auth/calendar.app.created" as const;

export interface GoogleSyncConnection {
  memberId: string;
  /** Id of the secondary calendar Fillmark created, e.g. "abc123@group.calendar.google.com". */
  calendarId: string;
  connectedAt: string;
}

export interface GoogleSyncResult {
  created: number;
  updated: number;
  deleted: number;
}

const NOT_BUILT = "Google Calendar sync is planned for v1.1. Use the calendar feed for now.";

/** TODO(v1.1): build the consent URL for `GOOGLE_SYNC_SCOPE` (PKCE + state bound to memberId). */
export function googleConnectUrl(_memberId: string, _redirectUri: string): string {
  throw new Error(NOT_BUILT);
}

/** TODO(v1.1): exchange the OAuth code, create the "Fillmark · <team>" calendar, store tokens. */
export async function googleCompleteConnect(
  _memberId: string,
  _code: string,
  _redirectUri: string,
): Promise<GoogleSyncConnection> {
  throw new Error(NOT_BUILT);
}

/**
 * TODO(v1.1): upsert one all-day event per shift (iCalUID = `eventUid(...)`) into the
 * Fillmark calendar and delete events whose shift is gone. Idempotent.
 */
export async function googlePushSchedule(
  _connection: GoogleSyncConnection,
  _input: ExportInput,
): Promise<GoogleSyncResult> {
  throw new Error(NOT_BUILT);
}

/** TODO(v1.1): delete the Fillmark calendar and forget the tokens. Never touches other calendars. */
export async function googleDisconnect(_connection: GoogleSyncConnection): Promise<void> {
  throw new Error(NOT_BUILT);
}
