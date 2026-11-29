# Deploying Fillmark

Production = **Hostinger managed Node.js hosting** (Unlimited plan, "Web app") building from
GitHub `main` with `next build` + `next start`, **Supabase** for Postgres, Auth and the daily
job, **Resend** for email. Optional: **Sentry** (errors), **UptimeRobot** (uptime).

> The founder's step-by-step checklist (only what still needs a person) is
> [`docs/LAUNCH.md`](LAUNCH.md). This page is the full reference. Hostinger and Supabase
> rename things now and then: match fields by meaning.

**State of the live project (2026-11-30):** migrations applied (`pnpm db:migrate`), the RLS
suites pass against it, Auth set to 6-digit codes valid 15 minutes with site URL
`https://fillmark.ai`, pg_cron + pg_net enabled with the daily job scheduled and its Vault
secrets set. Not done yet (needs a person): the Hostinger app itself (fillmark.ai still shows
Hostinger's "Coming soon" page), backup secrets, UptimeRobot.

## 0. Keys and secrets

- Supabase's **new key format** works everywhere: `sb_publishable_…` goes in
  `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), `sb_secret_…`
  in `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`). Legacy JWT keys work too.
- The secret key is only read by server code (`lib/supabase/admin.ts`, `server-only`). If a
  secret key is ever put in a `NEXT_PUBLIC_` variable, the app refuses to use it
  (`lib/env.ts`), and `pnpm scan:bundle` (run by CI after every build) fails if any secret
  value or secret-looking key reaches the browser bundle.
- `CRON_SECRET`: `openssl rand -base64 32`. It's in Hostinger (the app checks it) and in
  Supabase Vault (the cron job sends it).

## 1. Supabase

1. **Schema.** Apply `supabase/migrations` in order. Either:
   ```bash
   npx supabase link --project-ref <ref>
   ```
   ```bash
   npx supabase db push
   ```
   or, where only HTTPS works, with a personal access token (supabase.com → Account → Access
   Tokens): `SUPABASE_ACCESS_TOKEN=sbp_… pnpm db:migrate` (`--status` lists what's applied;
   both record into `supabase_migrations.schema_migrations`, so they agree).
2. **Verify access rules on the real database:** `SUPABASE_ACCESS_TOKEN=sbp_… pnpm
test:db:remote` runs the same RLS suites as `pnpm test` (init, waitlist, launch) against
   the project with throwaway users, and removes what it made.
3. **Auth → Sign In / Providers → Email:** Email on, **Confirm email off**, **Email OTP
   length 6**, **Email OTP expiration 900** seconds. (The live project was set this way
   through the Management API; a new project defaults to 8 digits and 1 hour.)
4. **Auth → URL Configuration:** Site URL `https://fillmark.ai`; redirect URLs
   `https://fillmark.ai/**` (plus `http://localhost:3000/**` for development).

### How sign-in and invite emails are sent (and why)

Fillmark does **not** use Supabase's mailer. The server asks Supabase Auth for the link and
the 6-digit code (`auth.admin.generateLink`, `lib/data/auth.ts`) and sends them itself
through Resend with our own React Email templates; invites, reminders and every other email
go the same way. Chosen over "Supabase custom SMTP" because:

- no project-wide hourly email cap (Supabase's mailer limits every sign-in in the project);
  our limits are per person and per IP, stored in the database (`lib/limits.ts`);
- one template system (light/dark, plain-text part, brand voice), versioned in git and tested;
- mail-scanner-safe: the link opens an interstitial whose button spends the token, the code
  always works;
- a failed send is visible to the app (friendly error, Sentry) instead of disappearing.

Supabase's built-in mailer stays unused. On new projects it only delivers to the project's
own team members, so nobody can use it to email strangers. Optionally (not needed), set
**Auth → Emails → SMTP Settings** to Resend (host `smtp.resend.com`, port `465`, user
`resend`, password a Resend API key, sender `hello@fillmark.ai`, name `Fillmark`), which
also unlocks editing Supabase's own templates (`supabase/templates/magic_link.html`).

## 2. Hostinger (hPanel)

1. **Websites → Add website → Node.js Apps / Web app** (if fillmark.ai currently shows a
   "Coming soon" page, it's a plain website: replace it with the Node.js app, or create the
   app and move the domain to it).
2. **Import from GitHub:** connect GitHub, authorise `nicolasadem/fillmark`, branch **main**.
3. **Build settings:**

   | Setting          | Value                                                                        |
   | ---------------- | ---------------------------------------------------------------------------- |
   | Framework preset | Next.js                                                                      |
   | Node.js version  | **22.x** (matches `.nvmrc` / `engines`)                                      |
   | Root directory   | `/`                                                                          |
   | Package manager  | **pnpm** (else npm with `corepack enable && pnpm install --frozen-lockfile`) |
   | Install command  | `pnpm install --frozen-lockfile`                                             |
   | Build command    | `pnpm build`                                                                 |
   | Start command    | `pnpm start` (reads `PORT`)                                                  |
   | Output directory | `.next`                                                                      |

4. **Environment variables** (all before the first build; `NEXT_PUBLIC_*` and `SENTRY_DSN`
   are read at build time, so changing them needs a redeploy):

   | Name                            | Value                                     | Required |
   | ------------------------------- | ----------------------------------------- | -------- |
   | `NEXT_PUBLIC_SUPABASE_URL`      | `https://<ref>.supabase.co`               | yes      |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `sb_publishable_…`                        | yes      |
   | `SUPABASE_SERVICE_ROLE_KEY`     | `sb_secret_…`                             | yes      |
   | `RESEND_API_KEY`                | `re_…` (a "sending access" key is enough) | yes      |
   | `EMAIL_FROM`                    | `Fillmark <hello@fillmark.ai>`            | yes      |
   | `APP_URL`                       | `https://fillmark.ai` (no trailing slash) | yes      |
   | `CRON_SECRET`                   | the secret from §0                        | yes      |
   | `SENTRY_DSN`                    | from Sentry (§5)                          | optional |
   | `SIGNUPS_PAUSED`                | `true` to pause new teams                 | optional |
   | `NEXT_PUBLIC_PLAUSIBLE_DOMAIN`  | `fillmark.ai`, for cookie-free analytics  | optional |
   | `SOLVER_URL`, `SOLVER_THREAD`   | see `.env.example`                        | optional |

   **Fail closed.** A production build whose `APP_URL` isn't localhost is a real deployment.
   If the Supabase URL, publishable key or secret key is missing there, real teams never
   run in memory: `/new`, sign-in, invites, "Your teams" and team pages show "We're doing
   maintenance", `/api/health` answers 503, and `/t/demo` keeps working. The fixed `123456`
   code, `/auth/dev-outbox` and `/dev/emails` never work on a real deployment, whatever is
   set.

5. **Deploy**, then attach `fillmark.ai` (Domains → connect, enable SSL). Pushes to `main`
   redeploy.

## 3. Verify

1. `https://fillmark.ai/api/health` →
   `{"ok": true, "mode": "supabase", "db": "ok", "highs": "ok", "thread": "ok", "env": {…}}`.
   `db: "ok"` is a real database round trip (this also keeps a free Supabase project awake);
   `highs`/`thread` prove the WebAssembly solver loads and runs in a worker thread.
2. `/t/demo` renders the sample team.
3. If any page errors with _"Couldn't find next-intl config file"_, Hostinger replaced the
   project's `next.config.mjs`: turn off any "optimise/override Next.js config" option.
4. Security headers: `curl -sI https://fillmark.ai | grep -i -E "content-security|strict-transport|frame|referrer"`.
5. Sign in with your email: one email with a code and a button arrives from Resend.

## 4. The daily job (reminders, purge)

`POST /api/cron/reminders` with `Authorization: Bearer <CRON_SECRET>`, once a day:

- homework reminders 3 and 7 days after someone's invite while they haven't pressed
  "Homework done"; review reminders 2 and 4 days after a draft for whoever hasn't decided
  (max 2 of each per person, never two in one run; rules in `lib/reminders/due.ts`);
- purges teams deleted more than 7 days ago; prunes rate-limit records older than 2 days.

It's idempotent (each reminder is claimed in the `reminders` table before it's sent; a retry
sends nothing twice), caps itself at 80 emails and ~70 s per run (the rest goes the next
day), and answers JSON like `{"ok":true,"purged":0,"sent":{"homework":1,"review":0}}`.

Supabase calls it: migration `20261130000100_launch_cron.sql` enables `pg_net` and `pg_cron`
and schedules `fillmark-daily` at 07:15 UTC, which runs `private.call_app(…)`. That reads the
URL and the secret from **Vault** (never from a migration). On the live project both are
set. For a new project, in **SQL Editor**:

```sql
select vault.create_secret('https://fillmark.ai', 'fillmark_app_url');
select vault.create_secret('<CRON_SECRET>', 'fillmark_cron_secret');
```

Check it: **Integrations → Cron** shows `fillmark-daily` and its runs; responses are in
`select status_code, content from net._http_response order by id desc limit 5;`. Run it now:
`select private.call_app('/api/cron/reminders');` or
`curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://fillmark.ai/api/cron/reminders`.

## 5. Monitoring

- **Uptime:** an UptimeRobot (free) HTTP(s) monitor on `https://fillmark.ai/api/health`
  every 5 minutes, alerting the founder by email (steps: `docs/LAUNCH.md`). 503 means the
  database or solver is down, or production is in maintenance mode.
- **Errors (optional):** set `SENTRY_DSN` (Sentry → project → Settings → Client Keys) and
  redeploy. Server errors (pages, actions, routes: `instrumentation.ts`) and browser errors
  (through our own `/api/client-errors`, so the CSP stays `'self'`) are sent without the
  SDK (`lib/monitoring/sentry.ts`). Before sending, emails, 6-digit codes, invite/feed
  tokens, keys and ids are scrubbed, and no user or IP is attached. Sentry's default alert
  rule emails you on every new issue; in Sentry → Settings → Security & Privacy, also turn on
  "Prevent storing of IP addresses".

## 6. Backups

`.github/workflows/backup.yml` runs nightly (03:17 UTC): `scripts/backup.sh` dumps the
database with `pg_dump` 17, encrypts it with `BACKUP_PASSPHRASE` (AES-256) and keeps it as a
workflow artifact for 30 days. Repository secrets (GitHub → Settings → Secrets and variables
→ Actions):

- `SUPABASE_DB_URL`: Supabase → **Connect** → **Session pooler** URI with the password.
  Use the pooler, not the "Direct connection": the direct host is IPv6-only and GitHub's
  runners are IPv4.
- `BACKUP_PASSPHRASE`: a long random passphrase kept in your password manager. Without it a
  backup can't be opened.

Restore: [`docs/RESTORE.md`](RESTORE.md) (tested).

## 7. Limits to remember

- Every request must finish well under **120 s**. The solver is capped at 15 s, one solve per
  team per 10 s (also persisted in the database), each in a worker thread.
- Abuse and cost limits live in the database (`public.rate_events`, `rate_take()`): sign-in
  codes 5 per address per hour (one per 30 s, 30 per IP per hour), new teams 5 per person
  and 10 per IP per day, invites 50 per team per day, waitlist 5 per IP per minute.
- Resend's free plan sends 100 emails a day (3,000 a month). A busy week of invites plus
  reminders can reach that: upgrade Resend before it does.
- Supabase's free plan pauses a project after a week without activity; the health check
  every 5 minutes and the daily job keep it awake.
- No Edge runtime, no image optimisation (`images.unoptimized`), no background processes.

## 8. Local development

```bash
pnpm install
```

```bash
cp .env.example .env.local
```

```bash
pnpm dev
```

Without Supabase variables the app runs in **local mode**: data in memory, any sign-in code
is `123456`, emails land in `/auth/dev-outbox`. For a local Supabase (needs Docker):
`npx supabase start`, `npx supabase db reset`, `pnpm db:seed`.

Tests: `pnpm check` (lint, format, types, unit + RLS on PGlite), `pnpm build && pnpm e2e`
(Playwright, desktop + phone, local mode), and against the real services
`pnpm build && pnpm e2e:real` with the Supabase, Resend and `CRON_SECRET` variables set
(emails go only to `delivered+…@resend.dev` test inboxes; it cleans up after itself).
