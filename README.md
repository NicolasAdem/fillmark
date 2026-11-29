# Fillmark

Fair, full-year work and on-call schedules for small teams of equals (2–15 people).
Everyone paints their year, a constraint solver (HiGHS) balances it, everybody signs off.

- **Spec, contract, conventions:** [docs/SPEC.md](docs/SPEC.md) (read this first)
- **Design system:** [docs/BRAND.md](docs/BRAND.md)
- **Deploying (Hostinger + Supabase):** [docs/DEPLOY.md](docs/DEPLOY.md)

## Quick start

Requires Node 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
```

```bash
cp .env.example .env.local
```

```bash
pnpm dev
```

Open http://localhost:3000. With no Supabase variables, the app runs in **demo mode**:
http://localhost:3000/t/demo shows the Dream Team sample without a database.

With a Supabase project (or `npx supabase start` locally), apply
`supabase/migrations`, fill `.env.local`, then seed Anna, Ben and Chloe:

```bash
pnpm db:seed
```

## Environment variables

| Name                            | Where                         | Required         | Purpose                                              |
| ------------------------------- | ----------------------------- | ---------------- | ---------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | browser + server (build time) | for real data    | Supabase project URL                                 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server (build time) | for real data    | anon / publishable key (RLS applies)                 |
| `SUPABASE_SERVICE_ROLE_KEY`     | server only                   | yes (production) | `sb_secret_…` (or legacy service_role); never public |
| `RESEND_API_KEY`                | server only                   | to send email    | Resend API key; without it emails are logged         |
| `EMAIL_FROM`                    | server only                   | no               | sender, default `Fillmark <hello@fillmark.ai>`       |
| `APP_URL`                       | server only                   | in production    | absolute origin for links in emails and feeds        |
| `CRON_SECRET`                   | server only                   | yes (production) | bearer secret Supabase cron sends to `/api/cron/*`   |
| `SENTRY_DSN`                    | server (build time)           | no               | error reports to Sentry, scrubbed (no SDK)           |
| `SIGNUPS_PAUSED`                | server only                   | no               | `true` pauses new teams with a polite message        |
| `SOLVER_URL`                    | server only                   | no               | remote solver (same JSON contract); HiGHS fallback   |
| `SOLVER_THREAD`                 | server only                   | no               | `off` = solve on the main thread (workaround only)   |

## Scripts

| Script                              | What it does                                               |
| ----------------------------------- | ---------------------------------------------------------- |
| `pnpm dev`                          | Dev server                                                 |
| `pnpm build` / `pnpm start`         | Production build / server (what Hostinger runs)            |
| `pnpm lint`                         | ESLint (zero warnings)                                     |
| `pnpm format` / `pnpm format:check` | Prettier                                                   |
| `pnpm typecheck`                    | Route types + `tsc --noEmit`                               |
| `pnpm test`                         | Vitest: unit tests + RLS tests (migration runs in PGlite)  |
| `pnpm e2e`                          | Playwright (smoke + journeys) against `pnpm build` output  |
| `pnpm check`                        | lint + format + typecheck + test                           |
| `pnpm db:seed`                      | Seed the Dream Team into Supabase (`--fresh` to recreate)  |
| `pnpm email:dev`                    | Preview React Email templates on :3001                     |
| `pnpm scan:bundle`                  | Fail if a secret reached the browser bundle (after build)  |
| `pnpm db:migrate`                   | Apply migrations over HTTPS (`SUPABASE_ACCESS_TOKEN`)      |
| `pnpm test:db:remote`               | The RLS/access suites against the real project             |
| `pnpm e2e:real`                     | The whole journey on real Supabase + Resend (test inboxes) |

CI (`.github/workflows/ci.yml`) runs lint, format, typecheck, unit tests, a production
build, the bundle secret scan and the e2e journeys on every push and pull request.
`backup.yml` backs the database up nightly; Dependabot opens weekly update PRs.
Deploying: `docs/DEPLOY.md`. Launching: `docs/LAUNCH.md`. Restoring: `docs/RESTORE.md`.

## Layout

```
app/(marketing)/        landing            app/api/solve/     solver endpoint (Node, HiGHS)
app/new/                create-team wizard app/api/feed/      .ics subscription feed
app/join/[token]/       invite             app/api/health/    deploy check
app/t/[teamId]/…        team app           app/auth/confirm/  magic-link landing
components/ui/          design system      lib/solver/        HiGHS MILP + explanations
lib/types.ts            shared types       lib/solver-contract.json  JSON Schema
lib/rules/registry.ts   rule templates     lib/validate.ts    contract validator
lib/data/               team data layer    lib/precheck.ts    instant feasibility checks
messages/en.json        every UI string    supabase/          migrations, RLS tests, config
```

Stack: Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, shadcn/ui on Radix,
Framer Motion (`motion`), lucide-react, Supabase, HiGHS (WebAssembly), Resend + React Email,
next-intl, date-holidays, Recharts, canvas-confetti.
