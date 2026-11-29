#!/usr/bin/env bash
# Restore a Fillmark backup (scripts/backup.sh) into a database. Full guide: docs/RESTORE.md.
#
#   TARGET_DB_URL=postgresql://…  BACKUP_PASSPHRASE=…  scripts/restore.sh fillmark-<stamp>.tar.gpg
#
# The target is a FRESH Supabase project (or a scratch Postgres with the same auth schema).
# Steps: decrypt, restore accounts (auth.users/identities), then the app schemas with their
# exact privileges. Supabase grants everything to anon/authenticated by default; those
# defaults are switched off while restoring (else column-level protections and function
# revokes from the migrations would silently widen), then switched back on.
set -euo pipefail

FILE="${1:?Usage: scripts/restore.sh <backup.tar.gpg>}"
: "${TARGET_DB_URL:?Set TARGET_DB_URL (the database to restore INTO)}"
: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
PG_RESTORE="${PG_RESTORE:-pg_restore}"
PSQL="${PSQL:-psql}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

gpg --batch --quiet --decrypt --passphrase-fd 3 "$FILE" 3<<<"$BACKUP_PASSPHRASE" | tar -C "$WORK" -xf -

DEFAULTS="anon, authenticated, service_role"
"$PSQL" "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -q <<SQL
alter default privileges in schema public revoke all on tables from $DEFAULTS;
alter default privileges in schema public revoke all on sequences from $DEFAULTS;
alter default privileges in schema public revoke all on functions from $DEFAULTS;
alter default privileges revoke execute on functions from public;
SQL

restore_defaults() {
  "$PSQL" "$TARGET_DB_URL" -v ON_ERROR_STOP=1 -q <<SQL
alter default privileges in schema public grant all on tables to $DEFAULTS;
alter default privileges in schema public grant all on sequences to $DEFAULTS;
alter default privileges in schema public grant all on functions to $DEFAULTS;
alter default privileges grant execute on functions to public;
SQL
}
trap 'restore_defaults; rm -rf "$WORK"' EXIT

# Accounts first: members.user_id and teams.created_by point at auth.users.
"$PG_RESTORE" --no-owner --single-transaction --exit-on-error --dbname "$TARGET_DB_URL" "$WORK/auth.dump"
# The public schema already exists in every Supabase project: skip its CREATE.
"$PG_RESTORE" --list "$WORK/app.dump" | grep -v -E '^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public ' > "$WORK/app.list"
"$PG_RESTORE" --no-owner --single-transaction --exit-on-error --use-list "$WORK/app.list" \
  --dbname "$TARGET_DB_URL" "$WORK/app.dump"

"$PSQL" "$TARGET_DB_URL" -At -c "select 'restored: ' || (select count(*) from public.teams) || ' teams, '
  || (select count(*) from public.members) || ' people, '
  || (select count(*) from auth.users) || ' accounts'"
