# Restoring Fillmark from a backup

Every night at 03:17 UTC the **Nightly backup** GitHub Action (`.github/workflows/backup.yml`)
runs `scripts/backup.sh`: a `pg_dump` of the database, encrypted with your
`BACKUP_PASSPHRASE` (AES-256), kept as a workflow artifact for **30 days**.

A backup holds the app data (schemas `public`, `private`, `supabase_migrations`: teams,
people, painted days, rules, schedules, reviews, activity, plus every table definition,
function, trigger, row-level security policy and grant) and the sign-in accounts
(`auth.users`, `auth.identities`). It does not hold Supabase settings (Auth, Vault secrets,
the cron job): you set those again in step 4.

> Tested: a backup made with `scripts/backup.sh` was restored with `scripts/restore.sh` into
> an empty Postgres 17 with Supabase's roles and default grants. Data, accounts, migration
> history, all policies, column-level grants and function permissions matched the source.

## 1. Get the backup file

1. GitHub → the `fillmark` repository → **Actions** → **Nightly backup**.
2. Open the run from the night you want → **Artifacts** → download
   `fillmark-backup-<number>`. Unzip it: inside is `fillmark-<date>.tar.gpg`.

Want a fresh one right now? **Actions → Nightly backup → Run workflow**.

## 2. Make somewhere to restore into

Restore into a **new, empty Supabase project** (Dashboard → New project, same region), never
on top of the live one. Then copy its connection string: the project's **Connect** button →
**Session pooler** → URI (put the database password in it).

To only look at a backup, any Postgres 17 works too (e.g. `docker run -e
POSTGRES_PASSWORD=x -p 5432:5432 postgres:17`), but run `supabase/tests/harness.ts`'s
`SUPABASE_SHIM` SQL in it first so the `auth` schema and roles exist.

## 3. Restore

On a computer with `gpg` and the Postgres 17 tools (`pg_restore`, `psql`):

```bash
TARGET_DB_URL='postgresql://postgres.<new-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres' \
BACKUP_PASSPHRASE='<your passphrase>' \
scripts/restore.sh fillmark-<date>.tar.gpg
```

It prints `restored: N teams, N people, N accounts`. What it does, in order: decrypts;
restores accounts first (people's rows point at them); restores the app schemas with their
exact privileges. Supabase grants everything to `anon` / `authenticated` by default, so the
script switches those defaults off while restoring and back on afterwards; without that, the
column-level protections from the migrations would silently widen.

By hand, the same thing is:

```bash
gpg --decrypt fillmark-<date>.tar.gpg | tar -xf -       # asks for the passphrase
pg_restore --no-owner --single-transaction --dbname "$TARGET_DB_URL" auth.dump
pg_restore --list app.dump | grep -v ' SCHEMA - public ' > app.list
pg_restore --no-owner --single-transaction --use-list app.list --dbname "$TARGET_DB_URL" app.dump
```

(only after running the four `alter default privileges … revoke` lines at the top of
`scripts/restore.sh` in the target, and the `grant` lines after).

## 4. Point Fillmark at the restored project

1. In the new project, redo `docs/DEPLOY.md` §1 steps 2–3 (Auth settings) and §4 (Vault
   secrets + cron; the cron migration `20261130000100_launch_cron.sql` can be re-run as is).
2. Hostinger → the website → **Environment variables**: replace `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` with the new project's values
   (Project Settings → API Keys), then **Redeploy** (public values are baked in at build).
3. GitHub → Settings → Secrets → update `SUPABASE_DB_URL` to the new project's Session pooler
   URI so tomorrow's backup reads from the right place.
4. Open `https://fillmark.ai/api/health`: `"db": "ok"`. Sign in and open a team.

People sign in with the same email as before; their codes go through Resend as usual.

## Deletion and retention

A team deleted in Fillmark is purged 7 days later; an account deleted in Fillmark is gone at
once. Backups are kept 30 days, so deleted data leaves the backups within 30 days. Restoring
an older backup brings deleted data back: if you ever restore, re-delete anything people asked
to be deleted since that night (in the Supabase dashboard's Table Editor).
