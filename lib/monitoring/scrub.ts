/**
 * Remove personal data before anything leaves for an error tracker. Pure, shared by the
 * server reporter and the browser tunnel, and unit tested.
 *
 *   emails            anna@example.com           -> [email]
 *   invite / feed     /join/<token>, /api/feed/… -> /join/[token]
 *   query secrets     ?token_hash=…&code=…       -> ?token_hash=[redacted]
 *   6-digit codes     "code 482913"              -> [code]
 *   bearer / keys     Bearer …, sb_secret_…, re_… -> [redacted]
 */
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const TOKEN_PATH = /\/(join|api\/feed)\/(?!download\/|print\/)[A-Za-z0-9_-]{16,}/g;
const QUERY_SECRET = /([?&](?:token_hash|token|code|email|next)=)[^&#\s"']*/gi;
const BEARER = /\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi;
const KEYS = /\b(sb_secret_|sb_publishable_|re_|sbp_)[A-Za-z0-9_-]{8,}/g;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;
const CODE = /\b\d{6}\b/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

export function scrubText(input: string, opts: { keepIds?: boolean } = {}): string {
  let s = input
    .replace(BEARER, "$1 [redacted]")
    .replace(JWT, "[redacted]")
    .replace(KEYS, "$1[redacted]")
    .replace(EMAIL, "[email]")
    .replace(TOKEN_PATH, "/$1/[token]")
    .replace(QUERY_SECRET, "$1[redacted]")
    .replace(CODE, "[code]");
  // Team and member ids aren't personal on their own, but they aren't needed either.
  if (!opts.keepIds) s = s.replace(UUID, "[id]");
  return s.slice(0, 8000);
}

/** A URL reduced to path + scrubbed query (no origin, no fragment). */
export function scrubUrl(url: string): string {
  try {
    const u = new URL(url, "https://fillmark.invalid");
    return scrubText(u.pathname + u.search);
  } catch {
    return scrubText(url);
  }
}
