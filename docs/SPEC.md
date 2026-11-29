# Fillmark — product spec, contract and conventions

Contract version: **1.3** (2026-11-30, launch). What changed since 1.2 (and before): see §11.
Operations: `docs/DEPLOY.md` (reference), `docs/LAUNCH.md` (founder checklist),
`docs/RESTORE.md` (backups).

This is the source of truth for everyone building Fillmark (fillmark.ai). Read it end to end
before your first commit. Sections 1–4 restate the founding brief verbatim; section 5 records
how the foundation implemented the contract; sections 6–10 are the working conventions.

---

## 1. Product

Fillmark builds a fair, full-year work/on-call schedule for small teams of equals (2-15
people). First real users: a 3-psychiatrist hospital team.

- One person creates a team (name field placeholder "Dream Team"), picks the year,
  country/region (public holidays) and how many people are needed on weekdays, weekends and
  holidays, and picks fairness rules from templates with tweakable numbers.
- Everyone is invited by email (passwordless: magic link + 6-digit code) and paints every day
  of the year as Available (default), Unavailable, Prefer to work, or Prefer not to work, then
  presses "Homework done".
- The creator sees who has done their homework. A constraint solver (HiGHS, no AI) generates
  the schedule or explains conflicts in plain language.
- Everyone reviews: all approve -> confetti, final. Anyone requests changes (comment required)
  -> whole team is emailed the reason, rules get adjusted, a new version is generated.
- Approved schedules export to a calendar subscription feed and Excel.
- Nobody is ever labelled "admin"; people appear by name. Tone: fast, beautiful, witty
  microcopy, fun but professional, never childish.

## 2. Stack (fixed)

Latest Next.js App Router, TypeScript strict, Tailwind, shadcn/ui, Framer Motion,
lucide-react; Supabase (Postgres, Auth email OTP + magic link, RLS); solver as a Next.js Node
route app/api/solve using the highs npm package (HiGHS WebAssembly); Resend + React Email;
next-intl (all strings in messages/en.json); date-holidays; Recharts; canvas-confetti; pnpm,
ESLint, Prettier, Vitest, Playwright. Exports (v1.2): `exceljs` (Excel), `ical.js` (dev only:
the tests parse the .ics feed with it).

Installed versions (see package.json): Next 16, React 19, Tailwind 4 (CSS-first config in
`app/globals.css`), TypeScript 6, next-intl 4, `motion` 14 (Framer Motion's current package;
import from `motion/react`), `radix-ui` (shadcn primitives), `vaul` (bottom sheet), `sonner`
(toasts), Vitest 5, Playwright 1.63, ESLint 9 (flat config).

## 3. Hosting (hard constraint)

The app runs on Hostinger managed Node.js hosting (Unlimited plan, "Web app"), deployed from
GitHub with `next build` and `next start`. No Python, no native binaries, no Vercel-only
features (no Edge runtime, no Vercel cron, no Vercel image optimization), no background
workers or WebSockets. Every request must finish well under 120 s. Scheduled jobs
(reminders) are triggered from Supabase.

What that means in code:

- Never `export const runtime = "edge"` (ESLint blocks it). Route handlers that do work set
  `export const runtime = "nodejs"`.
- `next.config.mjs` sets `images.unoptimized: true` (sharp is a native binary). Use plain
  `<img>` or `next/image` with `unoptimized`.
- No `setInterval` workers, queues or long-lived sockets on our server. Supabase Realtime is
  fine (the browser talks to Supabase directly). A `worker_thread` created for one request
  and ended with it is fine (the solver does this, §5.6); a pool or a thread that outlives
  its request is not.
- Solver budget: `LIMITS.solveTimeLimitMs` (15 s). Pass HiGHS `time_limit` accordingly.
- Optional `SOLVER_URL`: a remote solver speaking the same JSON contract; HiGHS is the
  fallback (README, docs/DEPLOY.md).
- Cron: Supabase `pg_cron` + `pg_net` POSTs to an app route guarded by `CRON_SECRET`
  (see docs/DEPLOY.md).
- `NEXT_PUBLIC_*` env vars are inlined at build time: set them in hPanel before deploying.

## 4. Contract (use exactly this)

### Repo layout

```
app/(marketing)/page.tsx        landing page
app/new/                        create-team wizard
app/join/[token]/               invite interstitial ("Continue as Anna")
app/t/[teamId]/                 team home (my shifts)
app/t/[teamId]/availability/    year painter
app/t/[teamId]/rules/           rules and holidays
app/t/[teamId]/schedule/        receipt, ribbon, list views
app/t/[teamId]/stats/           charts
app/t/[teamId]/review/          approve / request changes
app/api/feed/[token]/route.ts   .ics subscription feed
app/api/feed/download/[teamId]  Excel / CSV / .ics snapshot downloads (v1.2)
app/api/feed/print/[teamId]     the year on one printable page (v1.2)
app/api/solve/route.ts          solver endpoint (Node runtime, HiGHS)
app/dev/emails/                 every email template rendered with sample props (dev only)
app/me/                         "Your teams": every team, download my data, delete account (v1.3)
app/(marketing)/help/           FAQ + mailto (v1.3)
app/api/cron/reminders/         daily job: reminders, purge (v1.3, CRON_SECRET)
app/api/me/export/              "Download my data" JSON (v1.3)
app/api/client-errors/          browser error tunnel to Sentry (v1.3)
lib/limits.ts                   persisted abuse and cost limits (v1.3)
lib/reminders/due.ts            which reminders are due (pure, tested) (v1.3)
lib/monitoring/                 Sentry envelope sender + PII scrubber (v1.3)
scripts/backup.sh, restore.sh   encrypted pg_dump and its restore (v1.3)
scripts/db-migrate.ts           apply migrations over HTTPS (Management API) (v1.3)
lib/solver/                     model builder, solver, conflict explainer
lib/types.ts                    shared types
lib/solver-contract.json        JSON Schema of solve request/response
lib/rules/registry.ts           rule templates
lib/precheck.ts                 instant feasibility checks
emails/                         React Email templates
messages/en.json                every UI string
supabase/migrations/            schema + row-level security
docs/SPEC.md, docs/BRAND.md     spec and design system
```

### Data model

- teams: id, name, year, country, region, week_start, coverage_weekday, coverage_weekend,
  coverage_holiday, status (collecting, generating, review, approved), created_by;
  v1.3: created_at, deleted_at, deleted_by, previous_team_id, history (jsonb)
- members: id, team_id, user_id, name, email, color, submitted_at, joined_at,
  invite_token_hash; v1.3: invited_at
- availability: member_id, date, state (U, PW, PN); Available is the default and is not
  stored
- holidays: team_id, date, name, enabled
- coverage_overrides (v1.1): team_id, date, required — people needed on one date,
  overriding teams.coverage\_\* for that day
- rule_instances: id, team_id, template_id, params (jsonb), enabled, hard
- schedules: id, team_id, version, status (draft, rejected, approved), assignments (jsonb
  date -> member ids), stats, fairness, conflicts, rules_snapshot, created_at
- reviews: schedule_id, member_id, decision (approve, changes), reason_category, comment,
  created_at; v1.3: id (surrogate key), member_id nullable (set null when the person leaves)
- calendar_feeds: member_id, token_hash, created_at, revoked_at
- activity: team_id, member_id, action, details, created_at
- rate_events (v1.3, server only): bucket, key_hash (sha256), at
- reminders (v1.3, server only): team_id, member_id, kind (homework, review), cycle, n (1-2),
  sent_at; unique (member_id, kind, cycle, n)

### Solve contract (POST /api/solve)

Request

```
{ year, days: [{ date, required, isWeekend, holidayName? }],
  members: [{ id, name, fte }],
  availability: { [memberId]: { [date]: "U" | "PW" | "PN" } },
  rules: [{ id, templateId, params, hard }],
  previous?: { [date]: memberId[] }, lockedUntil?: date,
  weights?: { fairness, preferences, stability } }
```

Response

```
{ status: "optimal" | "feasible" | "relaxed" | "infeasible",
  assignments: { [date]: memberId[] },
  stats: { [memberId]: { total, weekends, holidays, hours, prefHonored, prefTotal, longestStreak } },
  fairness: [{ ruleId, label, target, actual: { [memberId]: n }, ok, note? }],
  conflicts: [{ ruleId, dates, memberIds, message, fixes: [{ label, patch }] }],
  brokenRules?: [{ ruleId, dates, message }],
  changedCells: number, solveMs: number }
```

Errors (v1.2): `{ error: "invalid_request" | "unauthorized" | "forbidden" | "too_large" |
"rate_limited" | "solver_failed", issues?, message?, retryAfterMs? }` with HTTP 400 / 401 /
403 / 413 / 429 / 500. The browser sends the team id in the `x-fillmark-team` header
(`SOLVE_TEAM_HEADER`); the route allows one solve per team per 10 s and answers 429 with
`Retry-After`.

Who may solve (v1.2), by that header: the demo team, anyone; any other team, a signed-in
member of it (401 signed out, 403 `forbidden` otherwise), in Supabase and local mode alike;
no header, refused with Supabase (401 / 403) and open in local mode (dev, CI).

### Version 1 rule templates

- C1 People needed per day: weekday 1, weekend 1, holiday 1. Hard.
- F1 Equal total days: within 1, proportional to availability. Hard band + soft.
- F2 Equal weekends: within 1, Sat+Sun. Hard band + soft.
- F3 Equal public holidays: within 1. Hard band + soft.
- S1 Max days in a row: 1. Hard.
- S2 Rest days after a shift: 1. Ideally (soft) by default; may be set Strict (hard). (v1.1)
- S5 No back-to-back weekends: on. Ideally (soft) by default; may be set Strict (hard). (v1.1)
- W4 Fixed day for a person: none by default. Hard.
- P1 Never on the same day: none by default. Hard.
- A2/A3 Preferences (prefer, prefer not): weights 2 and 3; max 6 prefer-not days per month.
  Soft, always on.
- ST1 Keep the previous version: on, past days locked. Soft.

---

## 5. How the foundation implemented the contract

Everything below is binding. Where the brief was silent, the decision is recorded here.

### 5.1 Types and schema

| What                                  | Where                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| Table rows (snake_case, 1:1 with SQL) | `lib/types.ts` (`TeamRow`, `MemberRow`, …)                                        |
| Solve request/response (camelCase)    | `lib/types.ts` (`SolveRequest`, `SolveResponse`, …)                               |
| JSON Schema of the same               | `lib/solver-contract.json` (`$defs.SolveRequest`, `$defs.SolveResponse`, …)       |
| Validator (browser + route)           | `lib/validate.ts`: `validateSolveRequest`, `validateSolveResponse`, `validateDef` |
| Solve error body (v1.1)               | `SolveErrorResponse` / `$defs.SolveErrorResponse`, header `SOLVE_TEAM_HEADER`     |
| supabase-js typing                    | `lib/supabase/database.types.ts` (derived from `lib/types.ts`)                    |
| Waitlist row (v1.2, server-only)      | `lib/types.ts` (`WaitlistRow`), `database.types.ts` (`waitlist`)                  |
| DB rows -> SolveRequest               | `lib/solve-request.ts`: `buildSolveRequest()`                                     |
| Browser call                          | `lib/solve-client.ts`: `requestSolve(req, { teamId })`                            |
| Team reads and writes (server)        | `lib/data/store.ts`: `getStore(teamId)` (§5.6)                                    |

Tests keep these in sync: the registry is checked against the schema param by param.

### 5.2 Decisions the brief left open

- **Dates** are `YYYY-MM-DD` strings (`ISODate`), always UTC. Use `lib/dates.ts`; never
  `new Date("2027-01-01")` with local getters. Formatting: `lib/i18n/format.ts` or next-intl's
  `useFormatter()` (both run in UTC).
- **ISO weekdays**: 1 = Monday … 7 = Sunday (`teams.week_start`, W4 `weekday`).
- **Weekends** are Saturday + Sunday (`isWeekend`). A "weekend" for S5 is keyed by its
  Saturday (`weekendKey`).
- **A2 and A3** are two templates (two catalogue ids, two weights) that the UI renders as one
  "Preferences" card (`group: "preferences"`). So the registry has 12 entries for the
  brief's 11 lines.
- **C1 vs teams.coverage\_\***: the team columns are the source of truth. `days[].required` is
  the date's `coverage_overrides` row if there is one, else the team column for its kind of
  day (holiday > weekend > weekday). Editing the C1 card writes the team columns; the C1
  rule row stays for its card and `hard` flag, and `buildSolveRequest` always sends C1's
  params from the team columns.
- **Coverage fixes (v1.1)**: a `{ kind: "coverage", dates, required }` patch from the solver
  or precheck writes `coverage_overrides` for exactly those dates. To change a whole kind of
  day, a fix is a `{ kind: "rule", ruleId: <C1>, params: { weekday: n } }` patch, which
  writes the team column (`lib/data/patch.ts`).
- **Hardness (v1.1)**: `RuleTemplate.hardness` is `hard`, `soft`, `band+soft` (F1-F3) or
  `either` (S2, S5). `canChooseHardness()` says whether the Strict / Ideally switch shows.
- **fte**: there is no `members.fte` column; `buildSolveRequest` sends `fte: 1`. **hours**:
  no shift-length setting; stats count 24 h per day (`HOURS_PER_SHIFT`). Both are open
  contract change requests.
- **Conflict fixes**: `patch` is a typed union `ConflictPatch` (`rule` | `coverage` |
  `holiday` | `availability`). The app applies a patch to the database, then re-solves.
- **Solver messages** (`conflicts[].message`, `fairness[].label`) are rendered server-side
  with copy from `messages/en.json` (`solver.*`) via `getTranslator()`.
- **Precheck** returns message keys + ICU values (not strings) so the UI formats them.
- **activity.id**: a `bigint identity` primary key was added (every table needs one).
- **Reason categories**: `fairness | availability | preferences | too_many_in_a_row | swap | other`.
- **Person colours**: `indigo | sky | teal | forest | olive | sand | rose | wine`.

### 5.3 Database behaviour (supabase/migrations)

Access model: members read their own team's data; write only their own availability and
reviews; any member edits team settings, holidays and rules. Column privileges narrow what
clients may update (`teams`: settings + status; `members`: name, color, submitted_at).

| Need                                     | Use                                                             |
| ---------------------------------------- | --------------------------------------------------------------- |
| Create a team + yourself as first member | `rpc("create_team", {...})` → team id                           |
| Invite someone (returns raw token once)  | `rpc("invite_member", { p_team_id, p_name, p_email, p_color })` |
| New link for someone who hasn't joined   | `rpc("reissue_invite", { p_member_id })`                        |
| "Continue as Anna" (works signed out)    | `rpc("invite_preview", { p_token })`                            |
| Claim the invite (email must match)      | `rpc("accept_invite", { p_token })` → team id                   |
| Calendar feed token (revokes older ones) | `rpc("rotate_feed_token", { p_member_id })`                     |
| Look up a feed by token (server)         | service role: `calendar_feeds.token_hash = hashToken(token)`    |

Automatic, via triggers:

- Every insert/update/delete on `teams`, `members`, `holidays`, `rule_instances` and
  `coverage_overrides` writes an `activity` row with `{ changed: { col: { from, to } } }` (or
  `{ row }`), attributed to the acting member. Token hashes never appear in activity.
  `coverage_overrides` actions: `coverage.added | coverage.updated | coverage.removed`.
- Painting is logged by the app, not a trigger: at most one `availability.updated` row per
  member per 5 minutes (`lib/data/availability.ts`), so "last active" moves.
- `schedules.version` is assigned 1, 2, 3 … per team (whatever you send is ignored).
- Reviews only on `draft` schedules. A `changes` review needs a non-blank comment and marks
  the schedule `rejected`. When every member has approved, the schedule and the team become
  `approved`.
- Only the person themselves can set their `submitted_at` ("Homework done").
- Max 15 members per team.

- **Painting lock (v1.2, migration `20261129130000_collecting_lock.sql`):** while a team's
  status is anything but `collecting` (a draft is in review, or the schedule is approved),
  client writes to `availability` and to `members.submitted_at` raise `team_locked`. A change
  request sets the team back to `collecting` (trigger `reviews_reopen`, and the review flow
  for the local store), which reopens both. The service role and cascading deletes are never blocked. The painter shows the same
  lock (read-only) and reloads into it if a save is refused.
- **Waitlist (v1.2, migration `20261129120000_landing_waitlist.sql`):** `public.waitlist`
  (email, source, created_at; unique on `lower(email)`). RLS on with no policies, no client
  privileges; only the service role inserts (the landing page's server action).

- **Launch (v1.3, migration `20261130000000_launch.sql`):**

  | Need                                             | Use                                                                                            |
  | ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
  | Join every team that invited my address          | `rpc("claim_invites")` → count (called after each sign-in)                                     |
  | Leave (last one out deletes the team)            | `rpc("leave_team", { p_team_id })`                                                             |
  | Soft-delete (type the name) / undo within 7 days | `rpc("delete_team", { p_team_id, p_confirm_name })`, `rpc("restore_team", …)`                  |
  | Next year (approved teams; copies team + people) | `rpc("plan_next_year", { p_team_id, p_history })` → rows with new member ids and invite tokens |
  | Years of this team I'm on                        | `rpc("team_years", { p_team_id })`                                                             |
  | Download my data / delete my account (DB half)   | `rpc("export_my_data")`, `rpc("delete_my_account_data")`                                       |
  | Take a rate-limit slot (service role)            | `rpc("rate_take", { p_bucket, p_key, p_max, p_window_seconds })` → 0 or seconds to wait        |
  | Health ping (service role)                       | `rpc("health_ping")`                                                                           |

  `create_team` allows 5 teams per email per day (also counted by `plan_next_year`);
  `invite_member` / `reissue_invite` 50 per team per day; both raise `rate_limited`.
  Removing a member keeps their reviews anonymised (`member_id` null) and approves the latest
  draft if everyone left has approved it. Lifecycle columns have no client privileges: only
  the RPCs change them. Activity: `member.left`, `team.deleted`, `team.restored`,
  `team.next_year`, `reminder.sent`. Activity for a team being deleted is skipped.

- **Daily job (v1.3, `20261130000100_launch_cron.sql`):** `pg_net` + `pg_cron` schedule
  `fillmark-daily` (07:15 UTC) → `private.call_app('/api/cron/reminders')`, with the URL and
  `CRON_SECRET` from Vault (`fillmark_app_url`, `fillmark_cron_secret`). Skipped where the
  extensions don't exist (PGlite).

Error codes raised (`DbErrorCode` in `database.types.ts`): `not_signed_in`, `not_a_member`,
`already_joined`, `invite_not_found`, `invite_claimed`, `email_mismatch`, `not_your_feed`,
`not_your_homework`, `schedule_closed`, `wrong_team`, `team_full`, `team_locked` (v1.2),
`rate_limited`, `name_mismatch`, `too_late`, `already_planned`, `not_approved`,
`team_deleted` (v1.3). Map them to friendly copy (`team.errors.*`). The app adds
`demo_read_only` (§5.5), `maintenance`, `signups_paused`, `too_many_codes`, `too_many_teams`,
`too_many_invites` (v1.3).

Realtime is enabled for `members`, `schedules`, `reviews`, `activity`.

The access suites (`supabase/tests/rls.test.ts`, `launch.test.ts`, `waitlist.test.ts`) run
every migration in PGlite on every `pnpm test`, and against the real project with
`pnpm test:db:remote` (same tests, `supabase/tests/harness.ts`, throwaway users, cleaned up).
Add a case when you add a policy. RLS audit (v1.3): every table in `public` has RLS on;
`waitlist`, `rate_events` and `reminders` have no client privileges at all (service role
only); `coverage_overrides` follows team settings; anonymous clients have no table
privileges.

### 5.4 Auth

Passwordless. The server asks Supabase for the link and the 6-digit code
(`auth.admin.generateLink`, `lib/data/auth.ts`) and sends them with our own template
(`emails/login-code.tsx`) through Resend; Supabase's mailer is never used (why:
docs/DEPLOY.md §1). Codes and links last 15 minutes (`otp_expiry = 900`, OTP length 6).
The link lands on `app/auth/confirm/route.ts`, which only redirects to an interstitial whose
button spends the token (mail scanners pre-click links); the code is verified with
`verifyOtp({ email, token, type: "email" })`. After either, `claim_invites` joins the teams
that invited the address. `proxy.ts` refreshes the session cookie.

Limits (v1.3, `lib/limits.ts`, in `rate_events`): 5 codes per address per hour, one per
30 s, 30 per IP per hour. Keys work in both formats: `sb_publishable_…` / `sb_secret_…` (or
legacy JWTs); a secret key in a `NEXT_PUBLIC_` variable is refused.

Clients: `lib/supabase/client.ts` (browser), `lib/supabase/server.ts` (RSC, actions, routes),
`lib/supabase/admin.ts` (service role, bypasses RLS; feeds, cron, seed only).

### 5.5 Demo mode

`/t/demo` renders the Dream Team fixture (`lib/fixtures/dream-team.ts`) with no database.
`getTeamShell()` in `lib/data/team.ts` handles it. Build your UI against it first; CI's e2e
smoke tests run in demo mode. Load the rest of the fixture with `dreamTeamRows()`.

**One demo story (v1.2).** `ensureDemoSchedules(teamId)` (`lib/data/demo.ts`; a no-op for
real teams) solves the Dream Team's year with the real solver, once per in-memory database
(concurrent first visits share one build), and writes this history with realistic
timestamps and activity rows:

1. v1, generated by Anna. Anna and Chloe approve; Ben asks for changes (reason
   `availability`): his sister's wedding falls on one of his weekends, and he marks that
   Saturday and Sunday Unavailable. v1 is `rejected`.
2. v2, re-solved around v1 (ST1), so only the days around the wedding move. Ben, Chloe and
   Anna approve: v2 and the team are `approved`.

So every screen (receipt, ribbon, list, stats, version switcher, "what changed", review
timeline, celebration) and every export (feed, Excel, CSV, print) has real data. It is
called by `getTeamShell` (every team page), the team home, the schedule loader and the
export loaders; nothing else may build demo schedules.

**The demo is read-only.** Every visitor shares it, so the local store refuses writes to the
demo team with `demo_read_only` (friendly copy under `team.errors` and `review.errors.demo`),
and the team actions refuse it before spending a solve. Exceptions: making a calendar-feed
link (so demo exports work) and the painter, which keeps the demo's paint in the tab. The
demo painter is a sandbox of the painting phase: it starts from the fixture's homework state
and never locks unless `?locked=1`.

Local mode: with no Supabase configured, every team (not only the demo) lives in an
in-memory store (`lib/data/store-local.ts`), sign-in is simulated (any code is `123456`) and
emails land in `/auth/dev-outbox`.

**Fail closed (v1.3).** `backendMode()` (`lib/env.ts`): `supabase`, `local` or
`maintenance`. A production build whose `APP_URL` isn't localhost (or has no `APP_URL`) is a
real deployment: without a complete Supabase config it is `maintenance`, never `local`. Then
`/new`, `/join`, `/auth`, `/me` and real team pages render `<Maintenance />`
(`components/team/maintenance.tsx`), `getStore()` throws `maintenance`, `/api/health`
answers 503, and `/t/demo` keeps working. `devToolsAllowed()` (the fixed code,
`/auth/dev-outbox`, `/dev/emails`) is false on every real deployment. Playwright runs
`next start` with `APP_URL=http://localhost:…`. The Playwright journeys run this way. The demo team is
read-only for writes from the painter (its paint stays in the tab).

### 5.6 The team data layer (`lib/data`)

Server components and server actions read and write through one interface, `Store`
(`lib/data/store.ts`), so the same code runs on Supabase (RLS applies, acting as the
signed-in person) and on the in-memory local store. Don't call `supabase.from(...)` in
feature code; add a `Store` method (both backends + a test) instead.

```ts
import { getStore } from "@/lib/data/store"; // server only
import { getTeamShell } from "@/lib/data/team"; // team + members + me, cached per request
const store = getStore(teamId);
```

| Need                           | Call                                                                     |
| ------------------------------ | ------------------------------------------------------------------------ |
| Signed-in user / my member row | `getUser()`, `currentMember(teamId)`                                     |
| Team, people                   | `getTeam`, `listMembers`, `updateTeam(teamId, TeamPatch)`                |
| Rules, holidays                | `listRules`, `upsertRule`, `listHolidays`, `setHolidayEnabled`, …        |
| Coverage overrides             | `listCoverageOverrides`, `setCoverageOverrides(teamId, dates, n/null)`   |
| Availability (team), my paint  | `listAvailability`, `saveAvailability(memberId, diff)`, `paint`          |
| Homework done                  | `setSubmitted(memberId, iso \| null)` (only yourself)                    |
| Schedules                      | `latestSchedule(teamId, { reviewableOnly })`, `insertSchedule`           |
| Every version (v1.2)           | `listSchedules(teamId)`: full rows, **oldest first**                     |
| Reviews (v1.2)                 | `listReviews(teamId)`, `submitReview(scheduleId, ReviewInput)`           |
| Exports (v1.2)                 | `approvedSchedule(teamId)` (latest approved; drafts are never exported)  |
| Calendar feeds (v1.2)          | `rotateFeedToken`, `revokeFeed`, `activeFeed` (yourself), `resolveFeed`  |
| Activity                       | `listActivity`, `lastActivity(teamId, action, memberId?)`, `logActivity` |
| Your teams (v1.3)              | `listMyTeams()`, `claimInvites()`                                        |
| Lifecycle (v1.3)               | `leaveTeam`, `deleteTeam(teamId, confirmName)`, `restoreTeam`            |
| Next year (v1.3)               | `planNextYear(teamId, history)`, `teamYears(teamId)`                     |
| Your data (v1.3)               | `exportMyData()`, `deleteMyAccountData()` (+ `deleteAccount()` in auth)  |

`listSchedules` is the one implementation (views and review both asked for it); review
screens read it newest first through `components/review/load.ts`. `submitReview` mirrors
the review triggers in the local store (`statusAfterReview`, `lib/data/review.ts`).
`resolveFeed(hashToken(token))` needs no session: on Supabase it is the one read that uses
the service role (calendar apps send no cookie). Writes to availability and homework throw
`team_locked` outside `collecting` in both backends (§5.3).

Helpers: `lib/data/generate.ts` (snapshot -> SolveRequest, response -> schedule row,
`isReviewable`), `lib/data/patch.ts` (`planPatch`: ConflictPatch -> writes),
`lib/data/fixes.ts` (precheck issues -> conflict cards), `lib/data/activity.ts` (activity
rows -> sentences), `lib/data/result.ts` (`ActionResult`, error codes under `team.errors`).
Server actions return `ActionResult` and never throw expected errors to the browser.

The solver runs each local HiGHS solve in a `worker_thread` created for that request and
terminated when it answers (`lib/solver/thread.ts`); `/api/health` reports `thread: "ok"`.

### 5.7 What reaches the browser (v1.2)

- **Messages.** The root layout sends only `SHARED_NAMESPACES` (`meta`, `common`, `brand`,
  `theme`, `states`, `errors`; `lib/i18n/client-messages.ts`). Areas whose client components
  translate wrap themselves in `<AppMessages>` (`components/ui/app-messages.tsx`, all
  messages): `app/t/[teamId]`, `app/new`, `app/join`, `app/auth`. The marketing layout sends
  the shared namespaces plus `marketing.demo` and `marketing.pricing.soon`. A new client
  component outside those areas must have its namespace added there.
- **Motion and toasts.** `MotionConfig` and the main `Toaster` live in `<AppProviders>`
  (`components/ui/app-providers.tsx`), mounted by the team and create-team layouts, not the
  root, so the landing page ships neither.
- **Fonts.** `app/fonts.ts`: Geist Sans and Mono, Latin subsets in `app/_fonts` (OFL);
  only Sans is preloaded. The landing page doesn't use Mono.
- **CSS** is inlined into the HTML (`experimental.inlineCss`).

---

### 5.8 Launch features (v1.3)

- **Self-service:** remove (any member, confirmation, `member.removed`), leave
  (`DangerZone`), delete team (type the name; everyone emailed `emails/team-deleted.tsx`;
  the team page becomes "Undo" until purge after 7 days; feeds and exports stop meanwhile),
  delete account (type your email; leaves every team, anonymises reviews and activity,
  deletes the auth user), download my data (`/api/me/export`), `/help`.
- **Next year:** "Plan {year+1}" on an approved team's home (`lib/data/next-year.ts`): same
  people (invites emailed), rules copied with member ids remapped (W4, P1), next year's
  date-holidays (holidays switched off this year stay off, by name), `teams.history.previous`
  = this year's per-person counts by email, shown on the rules page (`HistoryNote`). The
  team home links the years (`YearSwitcher`).
- **Reminders:** `lib/reminders/due.ts` + `app/api/cron/reminders`; templates `ReminderEmail`
  topics `homeworkAuto` / `reviewAuto`; unjoined people get a sign-in link
  (`claim_invites` joins them). Idempotent via the `reminders` table and Resend idempotency
  keys.
- **Limits:** see §5.4 and docs/DEPLOY.md §7. `SIGNUPS_PAUSED=true` pauses `/new` and
  `createTeamAction` politely (next year still works). IP limits skip requests without a
  client address.
- **Monitoring:** `/api/health` (database ping, solver, mode; 503 when not ok), optional
  Sentry (`instrumentation.ts`, `/api/client-errors`, `lib/monitoring`; scrubbed).
- **Security:** headers in `next.config.mjs` (CSP with `frame-ancestors 'none'`, HSTS,
  `Referrer-Policy` strict-origin-when-cross-origin and `no-referrer` on `/join` and `/auth`,
  nosniff, Permissions-Policy, COOP); `pnpm scan:bundle` fails CI on secrets in the browser
  bundle.
- **Backups:** `.github/workflows/backup.yml` nightly, `scripts/backup.sh` /
  `scripts/restore.sh`, 30-day artifacts. Dependabot weekly (npm, actions; minor+patch
  grouped).

## 6. Folder ownership

One owner per folder. Touch another agent's folder only to fix a build break, and say so in
your report.

| Agent                                  | Owns                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| solver                                 | `app/api/solve`, `lib/solver`, `lib/precheck.ts`                                                                                                                                                                                                                                                                                                                                                                             |
| painter                                | `app/t/[teamId]/availability`, `components/painter`                                                                                                                                                                                                                                                                                                                                                                          |
| team                                   | `app/new`, `app/join`, team home shell (`app/t/[teamId]/layout.tsx`, `app/t/[teamId]/page.tsx`, `lib/data` incl. `lib/data/demo.ts`), `app/t/[teamId]/rules`, `components/team`, `app/auth`                                                                                                                                                                                                                                  |
| views                                  | `app/t/[teamId]/schedule`, `app/t/[teamId]/stats`, `components/schedule`                                                                                                                                                                                                                                                                                                                                                     |
| review                                 | `app/t/[teamId]/review`, `emails`, `lib/email`, `components/review`, `app/dev/emails`                                                                                                                                                                                                                                                                                                                                        |
| exports                                | `app/api/feed` (feed, downloads, print), `lib/export`, `components/export`                                                                                                                                                                                                                                                                                                                                                   |
| landing                                | `app/(marketing)`, `public/brand`, `app/manifest.ts`, `app/robots.ts`, `app/sitemap.ts`                                                                                                                                                                                                                                                                                                                                      |
| foundation (shared; change by request) | `lib/types.ts`, `lib/solver-contract.json`, `lib/validate.ts`, `lib/rules/registry.ts`, `supabase/migrations/20261128000000_init.sql`, `lib/supabase`, `lib/i18n`, `lib/dates.ts`, `lib/brand.ts`, `lib/env.ts`, `lib/tokens.ts`, `lib/holidays.ts`, `lib/solve-request.ts`, `lib/fixtures`, `components/ui`, `app/globals.css`, `app/layout.tsx`, `app/providers.tsx`, `app/fonts.ts`, `app/_fonts`, config files, CI, docs |

Shared code you need but don't own: wrap or extend it inside your folder
(`components/painter/day-cell.tsx` composing `StateSwatch`), then request the upstream change.

New `components/ui` primitives: build in your folder first; propose promotion in your report.
Promoted in v1.1: `components/ui/fields.tsx` (Field, TextInput, SelectInput, InlineSelect,
NumberStepper, InlineNumber) and the `Toaster` `id` / `position` options.
Promoted in v1.2: `components/ui/logo.tsx` takes the landing's refined mark (the marketing
`BrandLogo` reuses it), `components/ui/app-providers.tsx` and `components/ui/app-messages.tsx`
(§5.7).

New migrations: allowed for additive objects that only your area uses (a view, an index, an
RPC), named `YYYYMMDDHHMMSS_<area>_<what>.sql`, with an RLS test. Remember the init migration
revokes default privileges: grant explicitly. Anything that changes a contract table, column,
policy or trigger is a contract change.

## 7. Strings (next-intl)

Every user-facing string lives in `messages/en.json`. No literals in JSX, including
`aria-label`s. Messages are typed (`global.d.ts`): a missing key fails `pnpm typecheck`.

Namespaces in use (v1.2) and their owners:

| Namespace                                                           | Owner                            |
| ------------------------------------------------------------------- | -------------------------------- |
| `meta`, `common`, `brand`, `theme`, `states`, `errors`              | foundation (append-only for all) |
| `team`, `newTeam`, `join`, `home`, `rules`, `shell`                 | team                             |
| `nav`                                                               | team (tab bar and sidebar)       |
| `painter`, `availability` (page title)                              | painter                          |
| `solver`                                                            | solver                           |
| `schedule`, `stats`                                                 | views                            |
| `review`, `emails`                                                  | review                           |
| `export`                                                            | exports                          |
| `marketing`                                                         | landing                          |
| `account`, `maintenance`, `team.lifecycle`, `marketing.help` (v1.3) | launch                           |

The scaffold's `landing` placeholder namespace is gone (the landing page uses `marketing`).
Shared error codes live under `team.errors` (`ErrorCode` in `lib/data/result.ts`); the
review flow maps its own under `review.errors`. Client components only see the namespaces
their area sends (§5.7).

Rules: edit only inside your namespace; never rename or delete a key someone else may use;
use ICU plurals (`{count, plural, one {# day} other {# days}}`) rather than string building.
Server code outside React: `getTranslator("namespace")` from `lib/i18n/translator.ts`.

Voice: see docs/BRAND.md, "Voice".

## 8. Code conventions

- TypeScript strict + `noUncheckedIndexedAccess`. No `any`; prefer `unknown` + narrowing.
- Server Components by default; `"use client"` only where interaction needs it.
- Import shared code via `@/…`. Server-only modules start with `import "server-only"`.
- Never import `lib/holidays.ts` (large dataset) or `lib/supabase/admin.ts` in client code.
- Use `cn()` for classes, design tokens (not hex), and the components in `components/ui`.
- Motion: 100–200 ms ease-out; wrap with `motion/react`; reduced motion is global.
- Tests: Vitest next to the code (`*.test.ts`); Playwright in `tests/e2e`. A feature isn't
  done without at least one test.
- Before pushing: `pnpm check` (lint, format, typecheck, unit tests) and `pnpm build`.

## 9. Commits

Conventional Commits, scope = your area:

```
feat(painter): drag across weeks to paint a vacation
fix(solver): keep locked days when a member leaves
test(review): approval flow marks schedule approved
docs(spec): note the precheck codes
```

Types: `feat`, `fix`, `perf`, `refactor`, `test`, `docs`, `style`, `chore`, `ci`. Imperative
mood, subject ≤ 72 characters, body explains why. Small commits; each one builds.

## 10. Changing the contract

The contract files are `lib/types.ts`, `lib/solver-contract.json`, `lib/validate.ts`,
`lib/rules/registry.ts` and the init migration. **Never edit them in a feature branch.**

Instead, put a "Contract change requests" section in your final report:

```
- File: lib/types.ts (and solver-contract.json)
  Change: add `members.fte numeric(3,2) default 1` and `SolveMember.fte` from it
  Why: part-time colleagues need proportional targets (F1)
  Who is affected: team (settings UI), solver (targets)
  Workaround in my branch: none needed / local type in lib/solver/types.ts
```

The foundation applies accepted requests in one place, with tests, so all agents move
together.

### Open requests (from the foundation)

1. `members.fte` (part-time) feeding `SolveMember.fte`.
2. Shift length (hours per day) per team, feeding `MemberStats.hours`.
3. Weekend days per country (Fri/Sat regions) instead of fixed Sat/Sun.

## 11. Contract changelog

### 1.3 (2026-11-30, launch)

- **Schema:** migrations `20261130000000_launch.sql` (teams lifecycle + next-year columns,
  `members.invited_at`, reviews outlive their author, `rate_events`, `reminders`, the RPCs in
  §5.3, limits inside `create_team` / `invite_member` / `reissue_invite`, `log_activity`
  skips deleted teams) and `20261130000100_launch_cron.sql` (pg_cron + pg_net + Vault).
  Applied to the live project; access suites pass there (`pnpm test:db:remote`).
- **Types:** `TeamRow` + `created_at`, `deleted_at`, `deleted_by`, `previous_team_id`,
  `history` (`TeamHistory`); `MemberRow.invited_at`; `ReviewRow.id`, `member_id: UUID | null`;
  new activity actions; `RateEventRow`, `ReminderRow`, RPC typings and error codes in
  `database.types.ts`; `ERROR_CODES` + 11 codes.
- **Store:** `listMyTeams`, `claimInvites`, `leaveTeam`, `deleteTeam`, `restoreTeam`,
  `planNextYear`, `teamYears`, `exportMyData`, `deleteMyAccountData` (both backends);
  `getStore()` returns a store that throws `maintenance` in production without Supabase.
- **Env:** `backendMode()`, `devToolsAllowed()`, `signupsPaused()`, new key names accepted,
  secret keys refused in public vars. New optional `SENTRY_DSN`, `SIGNUPS_PAUSED`.
- **Routes/pages:** `/me`, `/help`, `/api/cron/reminders`, `/api/me/export`,
  `/api/client-errors`, `app/global-error.tsx`; sign-in lands on `/me` by default.
- **Emails:** `team-deleted`, automatic reminder topics; Resend 429s are retried, replies go to
  hello@fillmark.ai.
- **Tests:** `supabase/tests/launch.test.ts` + harness (PGlite and remote),
  `lib/reminders/due.test.ts`, `lib/limits.test.ts`, `lib/env.test.ts`,
  `lib/monitoring/*.test.ts`, `lib/data/next-year.test.ts`, `tests/e2e/self-service.spec.ts`,
  `tests/e2e-real/journey.spec.ts` (real Supabase + Resend).
- **Docs:** DEPLOY rewritten, LAUNCH and RESTORE added, screenshots in `docs/screenshots`.

### 1.2 (2026-11-29, integration of views, review, exports and landing)

- **Store** (`lib/data/store.ts`, both backends): `listSchedules` (one implementation: full
  rows, oldest first; views and review had each added one), `listReviews`, `submitReview`,
  `approvedSchedule`, `rotateFeedToken`, `revokeFeed`, `activeFeed`, `resolveFeed`
  (`FeedBundle`). `ScheduleHeader` is dropped.
- **Painting lock**: migration `20261129130000_collecting_lock.sql` and the local store
  refuse availability and homework writes outside `collecting` with `team_locked`
  (`DbErrorCode`, `ERROR_CODES`, `team.errors.team_locked`); a `changes` review sets the
  team back to `collecting` in the database (`reviews_reopen`). RLS tests added.
- **Solve access**: `/api/solve` checks membership of the team in `x-fillmark-team`; the
  demo team stays open. `SolveErrorResponse.error` gains `forbidden` (403), also in
  `$defs.SolveErrorResponse`; copy in `solver.forbidden` / `solver.noTeam`.
- **Waitlist**: migration renamed to `20261129120000_landing_waitlist.sql` (it shared a
  timestamp with `coverage_overrides`); `WaitlistRow` in `lib/types.ts` and `waitlist` in
  `database.types.ts`, so the server action uses the typed admin client.
- **Demo**: one story for every screen (`ensureDemoSchedules`, §5.5); the views seed and the
  exports round-robin sample are removed. The demo team is read-only (`demo_read_only`).
- **Components wired**: the review page renders `FairnessReceipt`, `WhatChanged`, `MyShifts`
  and `ExportMenu`; the schedule page's status banner gets `ExportMenu` (approved only) and
  real decisions from `listReviews`; the team home renders `MyShifts` directly
  (`components/team/my-shifts-slot.tsx` and `components/schedule/export-slot.tsx` removed).
- **Copy**: the generate button reads "Generate v{n+1}" once a version exists
  (`team.generate.buttonNext`, replacing `buttonAgain`; `GenerateFlow` takes `nextVersion`);
  the counts strip says "Weekend days", matching the solver's `stats.weekends` (weekend
  days, not weekends).
- **Browser payload** (§5.7): shared messages only at the root, `AppMessages` /
  `AppProviders` in app areas, Latin font subsets, inlined CSS. Mobile Lighthouse on `/`:
  performance 94-95, accessibility / best practices / SEO 100.
- **Tests**: `tests/e2e/integration-journey.spec.ts` (the whole product, desktop and
  mobile), the demo story (`lib/data/demo.test.ts`, smoke), the lock and the demo guard
  (`lib/data/schedules.test.ts`, RLS), solve access (`app/api/solve/route.test.ts`).

### 1.1 (2026-11-29, integration of team, solver and painter)

- `SolveErrorResponse.error` gains `rate_limited` (+ `retryAfterMs`); also
  `$defs.SolveErrorResponse` in `lib/solver-contract.json`. `SOLVE_TEAM_HEADER`
  (`x-fillmark-team`) carries the team id; `requestSolve(req, { teamId })` sends it.
- `LIMITS.solveTimeLimitMs` 60 s -> 15 s. `SOLVER_URL` documented (.env.example, README,
  docs/DEPLOY.md).
- Registry: S2 and S5 have `hardness: "either"` (default Ideally, may be Strict);
  `canChooseHardness()`.
- New table `coverage_overrides` (migration `20261129000000_coverage_overrides.sql`): RLS
  like team settings, activity on change. `buildSolveRequest({ coverageOverrides })` uses it
  for `days[].required`; `RulesSnapshot.coverageOverrides` freezes it on a schedule;
  coverage fixes on dates write it (§5.2).
- Supabase auth `otp_expiry = 900` (15-minute links and codes).
- Painter persists through `lib/data` (`saveAvailability`, `setSubmitted`) and logs a
  debounced `availability.updated` activity row.
- Design system: `--state-u` oklch(0.55 0.12 22) (AA with white, tested); `Toaster`
  `position` option; form fields promoted to `components/ui/fields.tsx`.
- Solver concurrency: one worker thread per solve request (§5.6).
