# Deploying Fillmark

Production = **Hostinger managed Node.js hosting** (Unlimited plan, "Web app") building from
GitHub with `next build` + `next start`, and **Supabase** for Postgres, Auth and scheduled
jobs. Resend sends email.

> Hostinger's hPanel changes its labels from time to time. The steps below name every
> setting you need. If a field is named differently in your panel, match it by meaning.

## 0. Before you start

- A Supabase project (Free tier is fine to start).
- A Resend account with `fillmark.ai` verified as a sending domain.
- The GitHub repo `nicolasadem/fillmark`, with `main` green in CI.
- A random secret for cron: `openssl rand -base64 32`.

## 1. Supabase

1. **Schema.** Apply the migrations in `supabase/migrations` (in order):
   ```bash
   npx supabase link --project-ref <your-project-ref>
   ```
   ```bash
   npx supabase db push
   ```
   Or paste each file into Dashboard → SQL Editor and run it.
2. **Auth → Providers → Email:** enable Email, **disable** "Confirm email" (OTP sign-in
   confirms by itself), set **Email OTP length = 6**, OTP expiry 900 s (15-minute links and codes).
3. **Auth → URL Configuration:** Site URL `https://fillmark.ai`; add redirect URLs
   `https://fillmark.ai/**` (and your Hostinger temporary domain while testing).
4. **Auth → Email Templates:** for both **Magic Link** and **Confirm signup**, set the subject
   to `Your Fillmark code: {{ .Token }}` and paste `supabase/templates/magic_link.html` as the
   body. One email then carries both the link and the 6-digit code.
5. **Auth → SMTP Settings:** enable custom SMTP with Resend so auth email comes from your
   domain: host `smtp.resend.com`, port `465`, user `resend`, password = your Resend API key,
   sender `hello@fillmark.ai`, name `Fillmark`.
6. **Project Settings → API:** copy the Project URL, the `anon` (or publishable) key and the
   `service_role` (or secret) key for step 2.

## 2. Hostinger (hPanel)

1. **Websites → Add website → Node.js Apps / Web app.**
2. **Import from GitHub:** connect your GitHub account, authorise access to
   `nicolasadem/fillmark`, choose branch **`main`**.
3. **Build settings** (Hostinger usually detects Next.js and pre-fills these; check each):

   | Setting          | Value                                                                                  |
   | ---------------- | -------------------------------------------------------------------------------------- |
   | Framework preset | Next.js                                                                                |
   | Node.js version  | **22.x** (matches `.nvmrc` / `engines`)                                                |
   | Root directory   | `/` (repository root)                                                                  |
   | Package manager  | **pnpm** if offered (the repo has `pnpm-lock.yaml` and `packageManager: pnpm@10.28.0`) |
   | Install command  | `pnpm install --frozen-lockfile` (if the field exists)                                 |
   | Build command    | `pnpm build` (or script name `build`) — runs `next build`                              |
   | Start command    | `pnpm start` (or script name `start`) — runs `next start`, which reads `PORT`          |
   | Output directory | `.next`                                                                                |

   If the panel has no pnpm option: use npm with install command
   `corepack enable && pnpm install --frozen-lockfile`. Don't let it run a bare `npm install`:
   it would ignore the lockfile.

4. **Environment variables** (add all of them _before_ the first build; `NEXT_PUBLIC_*` are
   baked in at build time, so changing them later needs a redeploy):

   | Name                            | Value                                     |
   | ------------------------------- | ----------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`      | `https://<ref>.supabase.co`               |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key                    |
   | `SUPABASE_SERVICE_ROLE_KEY`     | service_role / secret key                 |
   | `RESEND_API_KEY`                | `re_…`                                    |
   | `EMAIL_FROM`                    | `Fillmark <hello@fillmark.ai>`            |
   | `APP_URL`                       | `https://fillmark.ai` (no trailing slash) |
   | `CRON_SECRET`                   | the random secret from step 0             |
   | `SOLVER_URL`                    | optional: remote solver URL (see below)   |
   | `NEXT_TELEMETRY_DISABLED`       | `1` (optional)                            |

   `SOLVER_URL` (optional): an HTTPS endpoint that takes the unchanged `SolveRequest` JSON
   and answers a `SolveResponse` (`lib/solver-contract.json`), e.g. a future OR-Tools
   service. Leave it unset to use the built-in HiGHS solver. If the remote solver errors,
   times out (15 s) or answers something invalid, `/api/solve` falls back to HiGHS.
   `SOLVER_THREAD=off` (optional, workaround only) solves on the main thread instead of a
   per-request worker thread.

5. **Deploy.** Then attach the domain `fillmark.ai` (Domains → connect, then enable SSL).
6. **Auto-deploy:** pushes to `main` redeploy. Keep `main` protected by CI.

## 3. Verify

1. Open `https://fillmark.ai/api/health`. Expect:
   ```json
   {
     "ok": true,
     "highs": "ok",
     "thread": "ok",
     "env": {
       "supabase": true,
       "serviceRole": true,
       "resend": true,
       "appUrl": true,
       "cronSecret": true
     }
   }
   ```
   `highs: "ok"` proves the WebAssembly solver loads and solves inside the deployed bundle;
   `thread: "ok"` proves a solve also runs in a worker thread (the path `/api/solve` uses,
   so one team's solve never blocks other requests).
2. Open `/t/demo`: the Dream Team demo renders with no database access.
3. **Config check.** There are reports that Hostinger's Next.js builder can generate its own
   `next.config` and silently ignore the project's. Fillmark needs its `next.config.mjs` (the
   next-intl plugin). If any page errors with _"Couldn't find next-intl config file"_,
   Hostinger replaced the config: in the build settings, turn off any "optimise/override
   Next.js config" option, or contact support to keep the repo's `next.config.mjs`. The
   solver doesn't depend on the config (`lib/solver/highs.ts` reads the `.wasm` from disk).
4. Sign in with your email: you should get one email with a code and a button.

## 4. Scheduled jobs (reminders) from Supabase

No Vercel cron, no workers: Supabase calls the app on a schedule. Enable the `pg_cron` and
`pg_net` extensions (Dashboard → Database → Extensions), store the secret in Vault, then
schedule an HTTPS call to `app/api/cron/reminders`, which must check
`Authorization: Bearer <CRON_SECRET>` and finish well under 120 s.

> **Not built yet (contract 1.2).** The reminder email template exists
> (`emails/reminder.tsx`) but the route doesn't. Until it lands, skip this section: nothing
> breaks, people just aren't reminded automatically (the in-app nudges still work).

```sql
select vault.create_secret('<CRON_SECRET>', 'cron_secret');

select cron.schedule(
  'fillmark-reminders',
  '0 8 * * *', -- daily, 08:00 UTC
  $$
  select net.http_post(
    url := 'https://fillmark.ai/api/cron/reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
```

## 5. Limits to remember

- Every request must finish well under **120 s**. The solver is capped at 15 s
  (`LIMITS.solveTimeLimitMs`), one solve per team per 10 s, each in a worker thread that
  ends with its request.
- No Edge runtime, no image optimisation (`images.unoptimized`), no background processes.
- `next start` serves everything; there is no separate static host.

## 6. Local development

```bash
pnpm install
```

```bash
cp .env.example .env.local
```

```bash
pnpm dev
```

Without Supabase variables the app runs in demo mode (`/t/demo`). For a full local stack
(needs Docker):

```bash
npx supabase start
```

```bash
npx supabase db reset
```

```bash
pnpm db:seed
```

`supabase start` prints the local URL and keys for `.env.local`; magic-link emails land in
Inbucket at http://localhost:54324.
