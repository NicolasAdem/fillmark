/**
 * Optional error reporting to Sentry (SENTRY_DSN), without the SDK: one HTTPS POST to the
 * project's envelope endpoint per error. Nothing to build or bundle, so the Hostinger build
 * is unchanged, and nothing happens at all when SENTRY_DSN is unset. Server-only.
 *
 * Personal data is scrubbed first (lib/monitoring/scrub.ts): no emails, codes, invite or
 * feed tokens, keys, user ids or IP addresses. Sentry's own "new issue" alert emails the
 * project owner (docs/DEPLOY.md, "Monitoring").
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { scrubText, scrubUrl } from "./scrub";

interface Dsn {
  endpoint: string;
  publicKey: string;
}

export function parseDsn(dsn: string | null | undefined): Dsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+/, "").split("/").pop();
    if (!u.username || !projectId) return null;
    return {
      endpoint: `${u.protocol}//${u.host}/api/${projectId}/envelope/`,
      publicKey: u.username,
    };
  } catch {
    return null;
  }
}

export interface ErrorContext {
  route?: string;
  url?: string;
  method?: string;
  platform?: "node" | "javascript";
  tags?: Record<string, string>;
}

function frames(stack: string | undefined) {
  if (!stack) return undefined;
  const out = stack
    .split("\n")
    .slice(1, 40)
    .map((line) => {
      const m = /at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line.trim());
      return m
        ? {
            function: m[1] ?? "?",
            filename: scrubText(m[2] ?? "?"),
            lineno: Number(m[3]),
            colno: Number(m[4]),
            in_app: !/node_modules/.test(m[2] ?? ""),
          }
        : null;
    })
    .filter((f): f is NonNullable<typeof f> => f !== null)
    .reverse(); // Sentry wants the oldest frame first.
  return out.length ? { frames: out } : undefined;
}

/** Build the envelope body for one error (exported for tests). */
export function buildEnvelope(err: unknown, ctx: ErrorContext, now = new Date()): string {
  const error =
    err instanceof Error ? err : new Error(typeof err === "string" ? err : "Non-Error thrown");
  const eventId = randomUUID().replace(/-/g, "");
  const event = {
    event_id: eventId,
    timestamp: now.toISOString(),
    platform: ctx.platform ?? "node",
    level: "error",
    environment:
      process.env.SENTRY_ENVIRONMENT ??
      (process.env.NODE_ENV === "production" ? "production" : "development"),
    release: process.env.SENTRY_RELEASE || undefined,
    server_name: undefined,
    tags: { ...(ctx.route ? { route: scrubText(ctx.route) } : {}), ...ctx.tags },
    request: ctx.url ? { url: scrubUrl(ctx.url), method: ctx.method } : undefined,
    // Never send who it was: no user id, no email, no IP address.
    user: { ip_address: null },
    exception: {
      values: [
        {
          type: error.name || "Error",
          value: scrubText(error.message || ""),
          stacktrace: frames(error.stack),
        },
      ],
    },
  };
  const header = { event_id: eventId, sent_at: now.toISOString() };
  return `${JSON.stringify(header)}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}\n`;
}

/** Report an error. Never throws, never waits more than 3 s. */
export async function captureException(err: unknown, ctx: ErrorContext = {}): Promise<void> {
  const dsn = parseDsn(process.env.SENTRY_DSN);
  if (!dsn) return;
  try {
    await fetch(`${dsn.endpoint}?sentry_key=${dsn.publicKey}&sentry_version=7`, {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope" },
      body: buildEnvelope(err, ctx),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Reporting must never break the request it reports on.
  }
}
