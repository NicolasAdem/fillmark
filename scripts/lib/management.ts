/**
 * Run SQL on the hosted Supabase database over HTTPS (Supabase Management API), for hosts
 * where a direct Postgres connection isn't possible (IPv6-only direct host, no TCP egress).
 *
 *   SUPABASE_ACCESS_TOKEN  personal access token (supabase.com -> Account -> Access Tokens).
 *                          A proxy that injects it may stand in ("proxy-injected").
 *   SUPABASE_PROJECT_REF   optional; derived from NEXT_PUBLIC_SUPABASE_URL otherwise.
 *
 * A multi-statement query runs as one implicit transaction; the result is the last
 * statement's rows. Errors throw with Postgres' message.
 */
export function projectRef(): string {
  const explicit = process.env.SUPABASE_PROJECT_REF;
  if (explicit) return explicit;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const match = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(url);
  if (!match?.[1]) throw new Error("Set SUPABASE_PROJECT_REF or NEXT_PUBLIC_SUPABASE_URL.");
  return match[1];
}

export async function managementSql<R = Record<string, unknown>>(
  query: string,
  parameters?: unknown[],
): Promise<R[]> {
  const token = process.env.SUPABASE_ACCESS_TOKEN || "proxy-injected";
  let res: Response;
  // The API throttles bursts (429): back off and retry rather than fail a long test run.
  for (let attempt = 0; ; attempt++) {
    res = await fetch(`https://api.supabase.com/v1/projects/${projectRef()}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(parameters?.length ? { query, parameters } : { query }),
    });
    if (res.status !== 429 || attempt >= 8) break;
    const retryAfter = Number(res.headers.get("retry-after"));
    await new Promise((r) =>
      setTimeout(
        r,
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 1000,
      ),
    );
  }
  const text = await res.text();
  if (!res.ok) {
    let message = text;
    try {
      message = (JSON.parse(text) as { message?: string }).message ?? text;
    } catch {
      // not JSON
    }
    throw new Error(message.replace(/^Failed to run sql query: /, ""));
  }
  return JSON.parse(text) as R[];
}

/** SQL literal for a JS value (tests and scripts only; never for user input). */
export function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `'${text.replace(/'/g, "''")}'`;
}

/** Replace $1, $2, … with literals (highest index first, so $10 isn't read as $1). */
export function inlineParams(sql: string, params: unknown[] = []): string {
  let out = sql;
  for (let i = params.length; i >= 1; i--) {
    out = out.replace(new RegExp(`\\$${i}(?![0-9])`, "g"), sqlLiteral(params[i - 1]));
  }
  return out;
}
