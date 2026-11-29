-- Contract 1.3: the daily job. Supabase calls the app (no workers on Hostinger):
-- pg_cron runs private.call_app('/api/cron/reminders') every day at 07:15 UTC, which POSTs
-- with pg_net and `Authorization: Bearer <CRON_SECRET>`. The route sends homework and review
-- reminders and purges teams deleted more than 7 days ago. It is idempotent, so a retry or
-- a manual call never sends anything twice.
--
-- The URL and the secret live in Supabase Vault, never in a migration:
--   select vault.create_secret('https://fillmark.ai', 'fillmark_app_url');
--   select vault.create_secret('<CRON_SECRET>', 'fillmark_cron_secret');
-- (docs/DEPLOY.md §4). Until both exist the job runs and does nothing.
--
-- Projects without pg_cron / pg_net (and the PGlite test database) skip the schedule.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.call_app(p_path text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_request bigint;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'fillmark_app_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'fillmark_cron_secret';
  if v_url is null or v_secret is null then
    raise notice 'fillmark cron: set the vault secrets fillmark_app_url and fillmark_cron_secret';
    return null;
  end if;
  select net.http_post(
    url := rtrim(v_url, '/') || p_path,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_secret,
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 90000
  ) into v_request;
  return v_request;
end;
$$;
revoke execute on function private.call_app(text) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule(
      'fillmark-daily',
      '15 7 * * *',
      $job$ select private.call_app('/api/cron/reminders') $job$
    );
  else
    raise notice 'pg_cron / pg_net not available: schedule the daily job by hand (docs/DEPLOY.md)';
  end if;
end;
$$;
