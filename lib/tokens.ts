/**
 * Invite and calendar-feed tokens. Raw tokens only ever live in emails / feed URLs; the
 * database stores sha256 hex (`public.hash_token()` in SQL computes the same digest).
 * Tokens are normally minted inside Postgres (invite_member, rotate_feed_token RPCs); use
 * `hashToken` server-side to look one up.
 */
import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 32 random bytes, base64url (43 chars). Same format as the SQL `public.new_token()`. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function tokenMatches(token: string, hash: string): boolean {
  const a = Buffer.from(hashToken(token), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Cheap shape check before touching the database. */
export function looksLikeToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{32,64}$/.test(token);
}
