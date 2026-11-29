/**
 * Server actions never throw to the browser for expected problems; they return one of these.
 * `error` is a key under `team.errors` in messages/en.json.
 */
export type ActionResult<T = undefined> =
  | (T extends undefined ? { ok: true } : { ok: true; data: T })
  | { ok: false; error: ErrorCode; detail?: string };

export const ERROR_CODES = [
  "not_signed_in",
  "not_a_member",
  "already_joined",
  "invite_not_found",
  "invite_claimed",
  "email_mismatch",
  "schedule_closed",
  "team_full",
  "team_locked",
  "demo_read_only",
  "invalid_input",
  "too_soon",
  "code_wrong",
  "patch_not_applicable",
  // v1.3 (launch)
  "maintenance",
  "signups_paused",
  "too_many_codes",
  "too_many_teams",
  "too_many_invites",
  "rate_limited",
  "name_mismatch",
  "too_late",
  "already_planned",
  "not_approved",
  "team_deleted",
  "unknown",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class DbError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "DbError";
  }
}

export function toErrorCode(err: unknown): ErrorCode {
  if (err instanceof DbError) return err.code;
  const message =
    err && typeof err === "object" && "message" in err ? String((err as Error).message) : "";
  const hit = ERROR_CODES.find((c) => c !== "unknown" && message.includes(c));
  return hit ?? "unknown";
}

export function fail(err: unknown): { ok: false; error: ErrorCode } {
  const code = toErrorCode(err);
  if (code === "unknown") console.error("[team] unexpected error", err);
  return { ok: false, error: code };
}

/** The database says `rate_limited`; tell people which limit they hit (v1.3). */
export async function asLimit<T>(
  code: "too_many_teams" | "too_many_invites",
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (toErrorCode(err) === "rate_limited") throw new DbError(code);
    throw err;
  }
}
