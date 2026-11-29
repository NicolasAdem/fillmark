#!/usr/bin/env node
/**
 * Fail if anything secret ended up in what browsers download (.next/static) or in the
 * prerendered HTML (.next/server/app/*.html). Run after `pnpm build` (CI does).
 *
 * Looks for: the server-only env values themselves (when set in this shell), and the
 * shapes of secret keys (Supabase sb_secret_/service_role JWT, Resend re_…, Supabase access
 * tokens sbp_…, Postgres URLs with passwords). The public sb_publishable_ key is expected.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOTS = [".next/static", ".next/server/app"];
const SECRET_ENV = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_DB_URL",
  "SUPABASE_ACCESS_TOKEN",
  "RESEND_API_KEY",
  "CRON_SECRET",
  "SENTRY_DSN",
  "BACKUP_PASSPHRASE",
];
const PATTERNS = [
  ["Supabase secret key", /sb_secret_[A-Za-z0-9_-]{10,}/],
  ["Supabase access token", /\bsbp_[a-f0-9]{20,}/],
  ["service_role JWT", /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*InNlcnZpY2Vfcm9sZS[A-Za-z0-9_-]*\./],
  ["Resend API key", /\bre_[A-Za-z0-9]{8}_[A-Za-z0-9]{16,}/],
  ["Postgres URL with password", /postgres(?:ql)?:\/\/[^:\s"'/]+:[^@\s"']{6,}@/],
];

function* files(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) yield* files(path);
    else if (/\.(js|mjs|css|html|json|txt|rsc|map)$/.test(name)) yield path;
  }
}

const values = SECRET_ENV.map((k) => [k, process.env[k]]).filter(([, v]) => v && v.length >= 12);
const hits = [];
let scanned = 0;
for (const root of ROOTS) {
  for (const path of files(root)) {
    // Server bundles may legitimately reference env names; only browser assets and HTML.
    if (root === ".next/server/app" && !path.endsWith(".html")) continue;
    scanned++;
    const text = readFileSync(path, "utf8");
    for (const [name, re] of PATTERNS)
      if (re.test(text)) hits.push(`${path}: looks like a ${name}`);
    for (const [name, value] of values)
      if (text.includes(value)) hits.push(`${path}: contains ${name}`);
  }
}

if (!scanned) {
  console.error("scan-bundle: nothing to scan. Run `pnpm build` first.");
  process.exit(2);
}
if (hits.length) {
  console.error(`scan-bundle: ${hits.length} problem(s):\n${hits.join("\n")}`);
  process.exit(1);
}
console.log(
  `scan-bundle: ${scanned} files clean (${values.length} secret env values checked, ${PATTERNS.length} patterns).`,
);
