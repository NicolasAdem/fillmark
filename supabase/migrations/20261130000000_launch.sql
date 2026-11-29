-- Contract 1.3: launch. Everything a public product needs that the 1.2 schema didn't have.
--
--   * teams: created_at, soft delete (deleted_at, deleted_by; purged by the daily cron after
--     7 days), next year (previous_team_id, history = last year's counts for fairness notes).
--   * members: invited_at (homework reminders count from it).
--   * reviews survive their author: member_id becomes nullable and is set null when the
--     member is removed or deletes their account ("anonymised"); a surrogate id is the key.
--   * rate_events + rate_take(): abuse and cost limits that hold across processes/restarts.
--   * reminders: the cron's ledger, so each reminder is sent at most once (idempotent).
--   * RPCs: claim_invites, leave_team, delete_team, restore_team, plan_next_year,
--     team_years, export_my_data, delete_my_account_data, health_ping.
--
-- Same conventions as the init migration: search_path = '', fully qualified names, explicit
-- grants (the init migration revoked the defaults).

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.teams
  add column created_at timestamptz not null default now(),
  add column deleted_at timestamptz,
  add column deleted_by text check (deleted_by is null or char_length(deleted_by) <= 60),
  add column previous_team_id uuid references public.teams (id) on delete set null,
  add column history jsonb not null default '{}'::jsonb check (jsonb_typeof(history) = 'object');
create index teams_previous_team_idx on public.teams (previous_team_id);
create index teams_deleted_at_idx on public.teams (deleted_at) where deleted_at is not null;
comment on column public.teams.deleted_at is 'Soft delete. Undo within 7 days; the daily cron purges the team after that.';
comment on column public.teams.history is 'Next year: {"previous": {"teamId", "year", "version", "byEmail": {email: {name, total, weekends, holidays}}}}.';

alter table public.members add column invited_at timestamptz not null default now();

-- Reviews keep their decision when their author leaves; the link to the person goes.
alter table public.reviews drop constraint reviews_pkey;
alter table public.reviews add column id bigint generated always as identity primary key;
alter table public.reviews alter column member_id drop not null;
alter table public.reviews add constraint reviews_schedule_member_key unique (schedule_id, member_id);
alter table public.reviews drop constraint reviews_member_id_fkey;
alter table public.reviews add constraint reviews_member_id_fkey
  foreign key (member_id) references public.members (id) on delete set null;
create index reviews_member_id_idx on public.reviews (member_id);

-- ---------------------------------------------------------------------------
-- Rate limits (service role only)
-- ---------------------------------------------------------------------------

create table public.rate_events (
  id bigint generated always as identity primary key,
  bucket text not null check (char_length(bucket) between 1 and 40),
  -- sha256 of bucket:key, so no raw email or IP address is stored.
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  at timestamptz not null default now()
);
create index rate_events_lookup_idx on public.rate_events (key_hash, at desc);
create index rate_events_at_idx on public.rate_events (at);
alter table public.rate_events enable row level security;
revoke all on public.rate_events from anon, authenticated;
grant select, insert, delete on public.rate_events to service_role;

-- Take one slot from a bucket: 0 = allowed (and recorded), else seconds until a slot frees.
create function public.rate_take(p_bucket text, p_key text, p_max int, p_window_seconds int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text := public.hash_token(p_bucket || ':' || lower(coalesce(p_key, '')));
  v_since timestamptz := now() - make_interval(secs => p_window_seconds);
  v_count int;
  v_oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext(v_hash));
  select count(*), min(at) into v_count, v_oldest
  from (
    select e.at from public.rate_events e
    where e.key_hash = v_hash and e.at > v_since
    order by e.at desc
    limit greatest(p_max, 1)
  ) recent;
  if v_count >= p_max then
    return greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())))::int);
  end if;
  insert into public.rate_events (bucket, key_hash) values (p_bucket, v_hash);
  return 0;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reminders ledger (service role only; the cron claims a row before it sends)
-- ---------------------------------------------------------------------------

create table public.reminders (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  kind text not null check (kind in ('homework', 'review')),
  -- What the reminder is about: the team (homework) or the schedule id (review).
  cycle uuid not null,
  n smallint not null check (n between 1 and 2),
  sent_at timestamptz not null default now(),
  unique (member_id, kind, cycle, n)
);
create index reminders_team_idx on public.reminders (team_id);
alter table public.reminders enable row level security;
revoke all on public.reminders from anon, authenticated;
grant select, insert, delete on public.reminders to service_role;

-- ---------------------------------------------------------------------------
-- Changed helpers and triggers
-- ---------------------------------------------------------------------------

-- Activity for a team that is being deleted (a cascade) is skipped: the row would point at
-- a team that no longer exists.
create or replace function public.log_activity(p_team_id uuid, p_action text, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.teams t where t.id = p_team_id) then
    return;
  end if;
  insert into public.activity (team_id, member_id, action, details)
  values (p_team_id, public.current_member_id(p_team_id), p_action, coalesce(p_details, '{}'::jsonb));
end;
$$;

-- Lifecycle columns are logged by the RPCs that change them, not as "settings changed".
create or replace function public.log_team_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_diff jsonb := public.jsonb_diff(to_jsonb(old), to_jsonb(new),
    array['deleted_at', 'deleted_by', 'history', 'previous_team_id', 'created_at']);
begin
  if v_diff <> '{}'::jsonb then
    perform public.log_activity(new.id, 'team.updated', jsonb_build_object('changed', v_diff));
  end if;
  return new;
end;
$$;

-- Leaving (and erasing an account) are logged as member.left; erasing drops the name.
create or replace function public.log_member_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_diff jsonb;
  v_safe text[] := array['invite_token_hash'];
  v_mode text := coalesce(current_setting('fillmark.leaving', true), '');
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.team_id,
      case when new.user_id is null then 'member.invited' else 'member.joined' end,
      jsonb_build_object('member_id', new.id, 'name', new.name));
    return new;
  elsif tg_op = 'DELETE' then
    if v_mode = 'erase' then
      perform public.log_activity(old.team_id, 'member.left', '{}'::jsonb);
    elsif v_mode = 'leave' then
      perform public.log_activity(old.team_id, 'member.left',
        jsonb_build_object('member_id', old.id, 'name', old.name));
    else
      perform public.log_activity(old.team_id, 'member.removed',
        jsonb_build_object('member_id', old.id, 'name', old.name));
    end if;
    return old;
  end if;

  if old.joined_at is null and new.joined_at is not null then
    perform public.log_activity(new.team_id, 'member.joined', jsonb_build_object('member_id', new.id));
  end if;
  if old.submitted_at is distinct from new.submitted_at then
    perform public.log_activity(new.team_id,
      case when new.submitted_at is null then 'member.unsubmitted' else 'member.submitted' end,
      jsonb_build_object('member_id', new.id));
  end if;
  v_diff := public.jsonb_diff(to_jsonb(old), to_jsonb(new),
    v_safe || array['submitted_at', 'joined_at', 'user_id', 'invited_at']);
  if v_diff <> '{}'::jsonb then
    perform public.log_activity(new.team_id, 'member.updated',
      jsonb_build_object('member_id', new.id, 'changed', v_diff));
  end if;
  return new;
end;
$$;

-- Existing people were invited no later than they joined (after the trigger above ignores it).
update public.members set invited_at = coalesce(joined_at, invited_at);

-- Reviews: a member_id set null by the foreign key (person left) is not a new review.
create or replace function public.guard_review()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status public.schedule_status;
  v_team uuid;
begin
  if tg_op = 'UPDATE' and new.member_id is null then
    return new;
  end if;
  select s.status, s.team_id into v_status, v_team from public.schedules s where s.id = new.schedule_id;
  if v_status is distinct from 'draft' then
    raise exception 'schedule_closed' using hint = 'Only draft schedules can be reviewed.';
  end if;
  if new.member_id is null or public.member_team_id(new.member_id) is distinct from v_team then
    raise exception 'wrong_team';
  end if;
  new.created_at := now();
  return new;
end;
$$;

-- Approval needs everyone who is on the team now (anonymised reviews don't count).
create function public.approve_if_unanimous(p_schedule_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team uuid;
  v_status public.schedule_status;
  v_members int;
  v_approvals int;
begin
  select team_id, status into v_team, v_status from public.schedules where id = p_schedule_id;
  if v_team is null or v_status <> 'draft' then
    return false;
  end if;
  select count(*) into v_members from public.members where team_id = v_team;
  select count(*) into v_approvals
  from public.reviews r join public.members m on m.id = r.member_id
  where r.schedule_id = p_schedule_id and r.decision = 'approve' and m.team_id = v_team;
  if v_members > 0 and v_approvals >= v_members then
    update public.schedules set status = 'approved' where id = p_schedule_id;
    update public.teams set status = 'approved' where id = v_team;
    perform public.log_activity(v_team, 'schedule.approved', jsonb_build_object('schedule_id', p_schedule_id));
    return true;
  end if;
  return false;
end;
$$;

create or replace function public.apply_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team uuid;
begin
  if new.member_id is null then
    return new;
  end if;
  select team_id into v_team from public.schedules where id = new.schedule_id;

  if new.decision = 'changes' then
    update public.schedules set status = 'rejected' where id = new.schedule_id;
    perform public.log_activity(v_team, 'review.changes', jsonb_build_object(
      'schedule_id', new.schedule_id, 'member_id', new.member_id,
      'reason_category', new.reason_category, 'comment', new.comment));
    return new;
  end if;

  perform public.log_activity(v_team, 'review.approved', jsonb_build_object(
    'schedule_id', new.schedule_id, 'member_id', new.member_id));
  perform public.approve_if_unanimous(new.schedule_id);
  return new;
end;
$$;

-- When someone leaves or is removed mid-review, everyone left may already have approved.
create function public.reevaluate_after_member_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draft uuid;
begin
  if not exists (select 1 from public.teams t where t.id = old.team_id) then
    return old;
  end if;
  select s.id into v_draft from public.schedules s
  where s.team_id = old.team_id and s.status = 'draft'
  order by s.version desc limit 1;
  if v_draft is not null then
    perform public.approve_if_unanimous(v_draft);
  end if;
  return old;
end;
$$;
create trigger members_reevaluate after delete on public.members
  for each row execute function public.reevaluate_after_member_delete();

-- ---------------------------------------------------------------------------
-- Team creation and invites: per-email and per-team limits enforced in the database too,
-- so calling the RPCs directly with the publishable key can't get around them.
-- ---------------------------------------------------------------------------

create or replace function public.create_team(
  p_name text,
  p_year int,
  p_country text,
  p_member_name text,
  p_region text default null,
  p_week_start int default 1,
  p_coverage_weekday int default 1,
  p_coverage_weekend int default 1,
  p_coverage_holiday int default 1,
  p_member_color text default 'indigo'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower((select auth.jwt()) ->> 'email');
  v_team uuid;
begin
  if v_uid is null or v_email is null then
    raise exception 'not_signed_in';
  end if;
  if public.rate_take('team_email', v_email, 5, 86400) > 0 then
    raise exception 'rate_limited' using hint = 'At most 5 new teams per person per day.';
  end if;
  insert into public.teams (name, year, country, region, week_start,
                            coverage_weekday, coverage_weekend, coverage_holiday, created_by)
  values (btrim(p_name), p_year, upper(p_country), nullif(btrim(p_region), ''), p_week_start,
          p_coverage_weekday, p_coverage_weekend, p_coverage_holiday, v_uid)
  returning id into v_team;

  insert into public.members (team_id, user_id, name, email, color, joined_at)
  values (v_team, v_uid, btrim(p_member_name), v_email, p_member_color, now());

  perform public.log_activity(v_team, 'team.created', jsonb_build_object('name', btrim(p_name)));
  return v_team;
end;
$$;

create or replace function public.invite_member(p_team_id uuid, p_name text, p_email text, p_color text default 'indigo')
returns table (member_id uuid, token text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := public.new_token();
  v_id uuid;
begin
  if not public.is_team_member(p_team_id) then
    raise exception 'not_a_member';
  end if;
  if public.rate_take('invite_team', p_team_id::text, 50, 86400) > 0 then
    raise exception 'rate_limited' using hint = 'At most 50 invites per team per day.';
  end if;
  insert into public.members (team_id, name, email, color, invite_token_hash)
  values (p_team_id, btrim(p_name), lower(btrim(p_email)), p_color, public.hash_token(v_token))
  returning id into v_id;
  return query select v_id, v_token;
end;
$$;

create or replace function public.reissue_invite(p_member_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := public.new_token();
  v_team uuid := public.member_team_id(p_member_id);
begin
  if v_team is null or not public.is_team_member(v_team) then
    raise exception 'not_a_member';
  end if;
  if public.rate_take('invite_team', v_team::text, 50, 86400) > 0 then
    raise exception 'rate_limited' using hint = 'At most 50 invites per team per day.';
  end if;
  update public.members set invite_token_hash = public.hash_token(v_token)
  where id = p_member_id and user_id is null;
  if not found then
    raise exception 'already_joined';
  end if;
  return v_token;
end;
$$;

-- ---------------------------------------------------------------------------
-- Self-service RPCs
-- ---------------------------------------------------------------------------

-- Join every team that invited the signed-in address (signing in proves the address).
-- Called after each sign-in, so a reminder link works even without the invite token.
create function public.claim_invites()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower((select auth.jwt()) ->> 'email');
  v_count int;
begin
  if v_uid is null or v_email is null then
    raise exception 'not_signed_in';
  end if;
  update public.members m set user_id = v_uid, joined_at = coalesce(m.joined_at, now())
  where m.user_id is null
    and m.email = v_email
    and not exists (select 1 from public.members x where x.team_id = m.team_id and x.user_id = v_uid)
    and exists (select 1 from public.teams t where t.id = m.team_id and t.deleted_at is null);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Leave a team. The last person out takes the team with them.
create function public.leave_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_member_id(p_team_id);
begin
  if v_me is null then
    raise exception 'not_a_member';
  end if;
  perform set_config('fillmark.leaving', 'leave', true);
  delete from public.members where id = v_me;
  perform set_config('fillmark.leaving', '', true);
  if not exists (select 1 from public.members where team_id = p_team_id) then
    delete from public.teams where id = p_team_id;
  end if;
end;
$$;

-- Soft-delete a team: type its name to confirm. Undo within 7 days (restore_team).
create function public.delete_team(p_team_id uuid, p_confirm_name text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_member_id(p_team_id);
  v_team public.teams%rowtype;
begin
  if v_me is null then
    raise exception 'not_a_member';
  end if;
  select * into v_team from public.teams where id = p_team_id for update;
  if v_team.deleted_at is not null then
    return v_team.deleted_at;
  end if;
  if lower(btrim(coalesce(p_confirm_name, ''))) <> lower(btrim(v_team.name)) then
    raise exception 'name_mismatch' using hint = 'Type the team name exactly to confirm.';
  end if;
  update public.teams
  set deleted_at = now(), deleted_by = (select m.name from public.members m where m.id = v_me)
  where id = p_team_id;
  perform public.log_activity(p_team_id, 'team.deleted', '{}'::jsonb);
  return now();
end;
$$;

create function public.restore_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted timestamptz;
begin
  if public.current_member_id(p_team_id) is null then
    raise exception 'not_a_member';
  end if;
  select deleted_at into v_deleted from public.teams where id = p_team_id for update;
  if v_deleted is null then
    return;
  end if;
  if v_deleted < now() - interval '7 days' then
    raise exception 'too_late' using hint = 'Teams can be restored for 7 days.';
  end if;
  update public.teams set deleted_at = null, deleted_by = null where id = p_team_id;
  perform public.log_activity(p_team_id, 'team.restored', '{}'::jsonb);
end;
$$;

-- Next year: a new team for year + 1 with the same settings and people. The caller joins at
-- once; everyone else gets a fresh invite token (returned once, for the invite emails).
-- Rules (their params name member ids) and holidays (date-holidays) are added by the app.
create function public.plan_next_year(p_team_id uuid, p_history jsonb default '{}'::jsonb)
returns table (new_team_id uuid, old_member_id uuid, new_member_id uuid, email text, name text, token text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower((select auth.jwt()) ->> 'email');
  v_old public.teams%rowtype;
  v_new uuid;
  v_member public.members%rowtype;
  v_token text;
  v_id uuid;
begin
  if v_uid is null or v_email is null then
    raise exception 'not_signed_in';
  end if;
  if not public.is_team_member(p_team_id) then
    raise exception 'not_a_member';
  end if;
  perform pg_advisory_xact_lock(hashtext('next-year:' || p_team_id::text));
  select * into v_old from public.teams where id = p_team_id;
  if v_old.deleted_at is not null then
    raise exception 'team_deleted';
  end if;
  if v_old.status <> 'approved' then
    raise exception 'not_approved' using hint = 'Approve this year first.';
  end if;
  if v_old.year >= 2100 then
    raise exception 'invalid_input';
  end if;
  if exists (select 1 from public.teams t where t.previous_team_id = p_team_id and t.deleted_at is null) then
    raise exception 'already_planned';
  end if;
  if public.rate_take('team_email', v_email, 5, 86400) > 0 then
    raise exception 'rate_limited' using hint = 'At most 5 new teams per person per day.';
  end if;

  insert into public.teams (name, year, country, region, week_start, coverage_weekday,
                            coverage_weekend, coverage_holiday, created_by, previous_team_id, history)
  values (v_old.name, v_old.year + 1, v_old.country, v_old.region, v_old.week_start,
          v_old.coverage_weekday, v_old.coverage_weekend, v_old.coverage_holiday, v_uid,
          v_old.id, coalesce(p_history, '{}'::jsonb))
  returning id into v_new;

  for v_member in
    select * from public.members m where m.team_id = p_team_id
    order by m.joined_at nulls last, m.invited_at
  loop
    if v_member.user_id = v_uid then
      insert into public.members (team_id, user_id, name, email, color, joined_at)
      values (v_new, v_uid, v_member.name, v_member.email, v_member.color, now())
      returning id into v_id;
      return query select v_new, v_member.id, v_id, v_member.email, v_member.name, null::text;
    else
      v_token := public.new_token();
      insert into public.members (team_id, name, email, color, invite_token_hash)
      values (v_new, v_member.name, v_member.email, v_member.color, public.hash_token(v_token))
      returning id into v_id;
      return query select v_new, v_member.id, v_id, v_member.email, v_member.name, v_token;
    end if;
  end loop;

  perform public.log_activity(v_new, 'team.created',
    jsonb_build_object('name', v_old.name, 'previous_team_id', v_old.id));
  perform public.log_activity(p_team_id, 'team.next_year',
    jsonb_build_object('team_id', v_new, 'year', v_old.year + 1));
end;
$$;

-- Every year of this team that the caller is on (joined or invited), oldest first.
create function public.team_years(p_team_id uuid)
returns table (team_id uuid, year int, name text, joined boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with recursive
  back as (
    select t.id, t.previous_team_id, 0 as depth from public.teams t
    where t.id = p_team_id and public.is_team_member(p_team_id)
    union all
    select p.id, p.previous_team_id, b.depth + 1 from public.teams p
    join back b on p.id = b.previous_team_id
    where b.depth < 30
  ),
  fwd as (
    select t.id, 0 as depth from public.teams t
    where t.id = p_team_id and public.is_team_member(p_team_id)
    union all
    select n.id, f.depth + 1 from public.teams n
    join fwd f on n.previous_team_id = f.id
    where f.depth < 30
  )
  select t.id, t.year::int, t.name,
         exists (select 1 from public.members m where m.team_id = t.id and m.user_id = (select auth.uid()))
  from public.teams t
  where t.id in (select id from back union select id from fwd)
    and t.deleted_at is null
    and exists (
      select 1 from public.members m
      where m.team_id = t.id
        and (m.user_id = (select auth.uid()) or m.email = lower((select auth.jwt()) ->> 'email'))
    )
  order by t.year;
$$;

-- Everything Fillmark stores about the signed-in person (the "Download my data" file).
create function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not_signed_in';
  end if;
  return jsonb_build_object(
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'team', jsonb_build_object('id', t.id, 'name', t.name, 'year', t.year, 'country', t.country,
                                   'region', t.region, 'status', t.status, 'created_at', t.created_at,
                                   'deleted_at', t.deleted_at),
        'you', jsonb_build_object('member_id', m.id, 'name', m.name, 'email', m.email, 'color', m.color,
                                  'invited_at', m.invited_at, 'joined_at', m.joined_at,
                                  'homework_done_at', m.submitted_at),
        'availability', coalesce((
          select jsonb_agg(jsonb_build_object('date', a.date, 'state', a.state) order by a.date)
          from public.availability a where a.member_id = m.id), '[]'::jsonb),
        'reviews', coalesce((
          select jsonb_agg(jsonb_build_object('schedule_version', s.version, 'decision', r.decision,
                                              'reason', r.reason_category, 'comment', r.comment,
                                              'at', r.created_at) order by s.version)
          from public.reviews r join public.schedules s on s.id = r.schedule_id
          where r.member_id = m.id), '[]'::jsonb),
        'calendar_links', coalesce((
          select jsonb_agg(jsonb_build_object('created_at', f.created_at, 'revoked_at', f.revoked_at)
                           order by f.created_at)
          from public.calendar_feeds f where f.member_id = m.id), '[]'::jsonb),
        'activity', coalesce((
          select jsonb_agg(jsonb_build_object('action', x.action, 'details', x.details, 'at', x.created_at)
                           order by x.id)
          from (select * from public.activity a where a.member_id = m.id order by a.id desc limit 2000) x),
          '[]'::jsonb)
      ) order by t.year, t.name)
      from public.members m join public.teams t on t.id = m.team_id
      where m.user_id = v_uid), '[]'::jsonb)
  );
end;
$$;

-- "Delete my account", the database half: leave every team (a team you're alone on goes
-- with you), drop invites to your address, strip your name from activity. Reviews stay,
-- anonymised (member_id set null). The app then deletes the auth user (admin API).
create function public.delete_my_account_data()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower((select auth.jwt()) ->> 'email');
  v_row record;
  v_count int := 0;
begin
  if v_uid is null then
    raise exception 'not_signed_in';
  end if;
  for v_row in
    select m.id, m.team_id from public.members m
    where m.user_id = v_uid or (m.user_id is null and m.email = v_email)
  loop
    update public.activity
    set details = (details - 'name') || jsonb_build_object('member_id', null)
    where team_id = v_row.team_id and details ->> 'member_id' = v_row.id::text;
    if (select count(*) from public.members where team_id = v_row.team_id) <= 1 then
      delete from public.teams where id = v_row.team_id;
    else
      perform set_config('fillmark.leaving', 'erase', true);
      delete from public.members where id = v_row.id;
      perform set_config('fillmark.leaving', '', true);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- /api/health: one cheap round trip (also keeps a free Supabase project from pausing).
create function public.health_ping()
returns int
language sql
stable
set search_path = ''
as $$ select 1 $$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function public.rate_take(text, text, int, int) from public, anon, authenticated;
revoke execute on function public.approve_if_unanimous(uuid) from public, anon, authenticated;
revoke execute on function public.reevaluate_after_member_delete() from public, anon, authenticated;
revoke execute on function public.claim_invites() from public, anon;
revoke execute on function public.leave_team(uuid) from public, anon;
revoke execute on function public.delete_team(uuid, text) from public, anon;
revoke execute on function public.restore_team(uuid) from public, anon;
revoke execute on function public.plan_next_year(uuid, jsonb) from public, anon;
revoke execute on function public.team_years(uuid) from public, anon;
revoke execute on function public.export_my_data() from public, anon;
revoke execute on function public.delete_my_account_data() from public, anon;
revoke execute on function public.health_ping() from public, anon, authenticated;

grant execute on function public.rate_take(text, text, int, int) to service_role;
grant execute on function public.health_ping() to service_role;
grant execute on function public.claim_invites() to authenticated;
grant execute on function public.leave_team(uuid) to authenticated;
grant execute on function public.delete_team(uuid, text) to authenticated;
grant execute on function public.restore_team(uuid) to authenticated;
grant execute on function public.plan_next_year(uuid, jsonb) to authenticated;
grant execute on function public.team_years(uuid) to authenticated;
grant execute on function public.export_my_data() to authenticated;
grant execute on function public.delete_my_account_data() to authenticated;
-- create_team / invite_member / reissue_invite were replaced: keep their grants explicit.
grant execute on function public.create_team(text, int, text, text, text, int, int, int, int, text) to authenticated;
grant execute on function public.invite_member(uuid, text, text, text) to authenticated;
grant execute on function public.reissue_invite(uuid) to authenticated;

-- Columns clients may write are unchanged (init migration): lifecycle columns move only
-- through the RPCs above.
