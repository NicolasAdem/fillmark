/**
 * Typed environment access. Public values are inlined at build time (Hostinger: set them
 * BEFORE the build). Server values throw a readable error when missing, at call time, so
 * `next build` never needs secrets.
 *
 * Supabase keys: the new format (`sb_publishable_…` in NEXT_PUBLIC_SUPABASE_ANON_KEY,
 * `sb_secret_…` in SUPABASE_SERVICE_ROLE_KEY) and the legacy JWT keys both work. The newer
 * variable names NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY / SUPABASE_SECRET_KEY are accepted too.
 */

/** True when a value is a server-only Supabase key (never allowed in a NEXT_PUBLIC_ var). */
export function isSecretSupabaseKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  const payload = key.split(".")[1];
  if (!payload || !key.startsWith("eyJ")) return false;
  try {
    const json = JSON.parse(
      typeof atob === "function"
        ? atob(payload.replace(/-/g, "+").replace(/_/g, "/"))
        : Buffer.from(payload, "base64url").toString("utf8"),
    ) as { role?: string };
    return json.role === "service_role";
  } catch {
    return false;
  }
}

/** Supabase config if present. Null = no database (demo / local mode, or maintenance). */
export function publicSupabaseEnv(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anonKey) return null;
  // A secret key in a public variable would be shipped to every browser: refuse to use it.
  if (isSecretSupabaseKey(anonKey)) return null;
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return publicSupabaseEnv() !== null;
}

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing environment variable ${name}. See README.md#environment-variables.`);
  }
  return value;
}

const LOOPBACK = /^(localhost|127(?:\.\d+){3}|\[::1\]|::1)$/i;

/** True for http(s)://localhost-style origins (dev, CI, e2e). */
export function isLoopbackUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return LOOPBACK.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * A real deployment: a production build whose APP_URL isn't localhost. A production build
 * WITHOUT an APP_URL counts as a real deployment too (fail closed). Local `next start`
 * runs (e2e, CI) set APP_URL=http://localhost:…
 */
export function isProductionDeployment(): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  return !isLoopbackUrl(process.env.APP_URL);
}

/**
 * Where real teams live:
 *   supabase     the database (production, or a developer pointing at Supabase)
 *   local        in memory: dev, CI and e2e only
 *   maintenance  a real deployment without a complete Supabase config. Real teams never run
 *                in memory in production: /new and team pages say "We're doing maintenance".
 * The demo team (/t/demo) is always local and keeps working.
 */
export type BackendMode = "supabase" | "local" | "maintenance";

export function backendMode(): BackendMode {
  const supabase = isSupabaseConfigured();
  if (isProductionDeployment()) {
    return supabase && !!serverSupabaseKey() ? "supabase" : "maintenance";
  }
  return supabase ? "supabase" : "local";
}

/** Dev-only helpers (fixed sign-in code, /auth/dev-outbox, /dev/emails): never in production. */
export function devToolsAllowed(): boolean {
  return !isProductionDeployment();
}

/** SIGNUPS_PAUSED=true: no new teams (existing teams, sign-in and next year keep working). */
export function signupsPaused(): boolean {
  return /^(1|true|yes|on)$/i.test(process.env.SIGNUPS_PAUSED ?? "");
}

function serverSupabaseKey(): string | undefined {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || undefined;
}

export const serverEnv = {
  supabaseServiceRoleKey: () => required("SUPABASE_SERVICE_ROLE_KEY", serverSupabaseKey()),
  hasServiceRoleKey: () => !!serverSupabaseKey(),
  resendApiKey: () => process.env.RESEND_API_KEY ?? null,
  emailFrom: () => process.env.EMAIL_FROM ?? "Fillmark <hello@fillmark.ai>",
  cronSecret: () => process.env.CRON_SECRET || null,
  sentryDsn: () => process.env.SENTRY_DSN || null,
  /** Absolute origin used in emails and calendar feeds, no trailing slash. */
  appUrl: () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
};
