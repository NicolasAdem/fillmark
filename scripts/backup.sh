#!/usr/bin/env bash
# Encrypted backup of the Fillmark database. Used nightly by .github/workflows/backup.yml;
# works the same on any machine with pg_dump 17 and gpg (docs/RESTORE.md).
#
#   SUPABASE_DB_URL=postgresql://…  BACKUP_PASSPHRASE=…  scripts/backup.sh [out-dir]
#
# Writes <out-dir>/fillmark-<UTC stamp>.tar.gpg (AES-256, symmetric) containing:
#   app.dump   schemas public, private, supabase_migrations: tables, data, functions, triggers,
#              row-level security policies and grants (pg_dump custom format)
#   auth.dump  sign-in accounts (auth.users, auth.identities), data only
#   README.txt what this is and where the restore steps live
# Nothing unencrypted is left behind.
set -euo pipefail

: "${SUPABASE_DB_URL:?Set SUPABASE_DB_URL (Supabase: Connect -> Session pooler URI)}"
: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
OUT="${1:-.}"
PG_DUMP="${PG_DUMP:-pg_dump}"
STAMP="$(date -u +%Y-%m-%dT%H%MZ)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

"$PG_DUMP" "$SUPABASE_DB_URL" --format=custom --no-owner \
  --schema=public --schema=private --schema=supabase_migrations --file="$WORK/app.dump"
"$PG_DUMP" "$SUPABASE_DB_URL" --format=custom --no-owner --data-only \
  --table=auth.users --table=auth.identities --file="$WORK/auth.dump"
printf 'Fillmark database backup %s\nRestore: docs/RESTORE.md in the fillmark repository.\n' \
  "$STAMP" > "$WORK/README.txt"

# Sanity check: both archives are readable and the app tables are in there.
pg_restore --list "$WORK/app.dump" | grep -q "TABLE DATA public teams"
pg_restore --list "$WORK/auth.dump" > /dev/null

mkdir -p "$OUT"
tar -C "$WORK" -cf - app.dump auth.dump README.txt |
  gpg --batch --yes --quiet --symmetric --cipher-algo AES256 \
    --passphrase-fd 3 --output "$OUT/fillmark-$STAMP.tar.gpg" 3<<<"$BACKUP_PASSPHRASE"
echo "backup: $OUT/fillmark-$STAMP.tar.gpg ($(du -h "$OUT/fillmark-$STAMP.tar.gpg" | cut -f1))"
