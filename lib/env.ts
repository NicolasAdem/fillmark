/**
 * Typed environment access. Public values are inlined at build time (Hostinger: set them
 * BEFORE the build). Server values throw a readable error when missing, at call time, so
 * `next build` never needs secrets.
 */

/** Supabase config if present. Null = "demo mode" (no database; see lib/data/team.ts). */
export function publicSupabaseEnv(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && anonKey ? { url, anonKey } : null;
}

export function isSupabaseConfigured(): boolean {
  return publicSupabaseEnv() !== null;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. See README.md#environment-variables.`);
  }
  return value;
}

export const serverEnv = {
  supabaseServiceRoleKey: () => required("SUPABASE_SERVICE_ROLE_KEY"),
  resendApiKey: () => process.env.RESEND_API_KEY ?? null,
  emailFrom: () => process.env.EMAIL_FROM ?? "Fillmark <hello@fillmark.ai>",
  cronSecret: () => required("CRON_SECRET"),
  /** Absolute origin used in emails and calendar feeds, no trailing slash. */
  appUrl: () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
};
