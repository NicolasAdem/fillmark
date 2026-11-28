-- Fillmark: initial schema, row-level security, RPCs and activity triggers.
--
-- Access model (nobody is an "admin"; everyone on a team is an equal):
--   * Members read everything that belongs to their own team.
--   * Members write only their own availability and their own reviews.
--   * Any member may edit team settings, holidays and rules. Every such change writes an
--     activity row (trigger), so the team can see who changed what.
--   * Invite and calendar-feed tokens are stored as sha256 hex, never in the clear. Raw
--     tokens are minted by RPCs below and returned exactly once.
--
-- Conventions: all functions use `set search_path = ''` and fully qualified names.
-- Policies wrap auth.uid() in a sub-select so Postgres evaluates it once per statement.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.team_status as enum ('collecting', 'generating', 'review', 'approved');
create type public.availability_state as enum ('U', 'PW', 'PN');
create type public.schedule_status as enum ('draft', 'rejected', 'approved');
create type public.review_decision as enum ('approve', 'changes');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  year smallint not null check (year between 2024 and 2100),
  country text not null check (country ~ '^[A-Z]{2}$'),
  region text check (region is null or char_length(region) between 1 and 16),
  week_start smallint not null default 1 check (week_start between 1 and 7),
  coverage_weekday smallint not null default 1 check (coverage_weekday between 0 and 15),
  coverage_weekend smallint not null default 1 check (coverage_weekend between 0 and 15),
  coverage_holiday smallint not null default 1 check (coverage_holiday between 0 and 15),
  status public.team_status not null default 'collecting',
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
comment on column public.teams.week_start is 'ISO weekday the calendar starts on: 1 = Monday ... 7 = Sunday.';
comment on column public.teams.region is 'date-holidays region/state code, e.g. CA. Null = national holidays only.';

create table public.members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  color text not null default 'indigo'
    check (color in ('indigo', 'sky', 'teal', 'forest', 'olive', 'sand', 'rose', 'wine')),
  submitted_at timestamptz,
  joined_at timestamptz,
  invite_token_hash text unique check (invite_token_hash is null or invite_token_hash ~ '^[0-9a-f]{64}$'),
  unique (team_id, email),
  unique (team_id, user_id)
);
create index members_user_id_idx on public.members (user_id);
comment on column public.members.invite_token_hash is 'sha256 hex of the invite token (public.hash_token). The raw token only exists in the invite email.';

create table public.availability (
  member_id uuid not null references public.members (id) on delete cascade,
  date date not null,
  state public.availability_state not null,
  primary key (member_id, date)
);
comment on table public.availability is 'Only non-default days. No row = Available.';

create table public.holidays (
  team_id uuid not null references public.teams (id) on delete cascade,
  date date not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  enabled boolean not null default true,
  primary key (team_id, date)
);

create table public.rule_instances (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  template_id text not null
    check (template_id in ('C1', 'F1', 'F2', 'F3', 'S1', 'S2', 'S5', 'W4', 'P1', 'A2', 'A3', 'ST1')),
  params jsonb not null default '{}'::jsonb check (jsonb_typeof(params) = 'object'),
  enabled boolean not null default true,
  hard boolean not null default false,
  unique (team_id, template_id)
);

create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  version integer not null,
  status public.schedule_status not null default 'draft',
  assignments jsonb not null default '{}'::jsonb check (jsonb_typeof(assignments) = 'object'),
  stats jsonb not null default '{}'::jsonb,
  fairness jsonb not null default '[]'::jsonb,
  conflicts jsonb not null default '[]'::jsonb,
  rules_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (team_id, version)
);

create table public.reviews (
  schedule_id uuid not null references public.schedules (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  decision public.review_decision not null,
  reason_category text check (
    reason_category is null
    or reason_category in ('fairness', 'availability', 'preferences', 'too_many_in_a_row', 'swap', 'other')
  ),
  comment text check (comment is null or char_length(comment) <= 2000),
  created_at timestamptz not null default now(),
  primary key (schedule_id, member_id),
  constraint changes_need_a_comment
    check (decision = 'approve' or (comment is not null and char_length(btrim(comment)) > 0))
);

create table public.calendar_feeds (
  member_id uuid not null references public.members (id) on delete cascade,
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index calendar_feeds_member_id_idx on public.calendar_feeds (member_id);

create table public.activity (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  member_id uuid references public.members (id) on delete set null,
  action text not null check (char_length(action) between 1 and 64),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_team_created_idx on public.activity (team_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- sha256 hex, identical to lib/tokens.ts hashToken().
create function public.hash_token(token text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(token, 'UTF8'), 'sha256'), 'hex');
$$;

-- 32 random bytes, base64url without padding (43 chars), like lib/tokens.ts newToken().
create function public.new_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
$$;

-- Is the signed-in user a member of this team? SECURITY DEFINER avoids RLS recursion.
create function public.is_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.team_id = p_team_id and m.user_id = (select auth.uid())
  );
$$;

-- The signed-in user's member id on a team (null if not a member).
create function public.current_member_id(p_team_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.members m
  where m.team_id = p_team_id and m.user_id = (select auth.uid());
$$;

-- Team of a member row (bypasses RLS; used inside policies).
create function public.member_team_id(p_member_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.team_id from public.members m where m.id = p_member_id;
$$;

-- Does this member row belong to the signed-in user?
create function public.is_own_member(p_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.id = p_member_id and m.user_id = (select auth.uid())
  );
$$;

-- True when the current statement comes from a client (PostgREST anon/authenticated),
-- false for service role, migrations, seeds and SECURITY DEFINER functions.
create function public.is_client_request()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_user in ('authenticated', 'anon');
$$;

-- Insert an activity row. Used by triggers and RPCs only.
create function public.log_activity(p_team_id uuid, p_action text, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.activity (team_id, member_id, action, details)
  values (p_team_id, public.current_member_id(p_team_id), p_action, coalesce(p_details, '{}'::jsonb));
end;
$$;

-- {col: {from, to}} for columns that changed, minus excluded ones.
create function public.jsonb_diff(p_old jsonb, p_new jsonb, p_exclude text[] default '{}')
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)),
    '{}'::jsonb
  )
  from jsonb_each(p_new) n
  join jsonb_each(p_old) o using (key)
  where n.value is distinct from o.value and not (n.key = any (p_exclude));
$$;

-- ---------------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------------

-- Teams hold 2-15 people; the hard ceiling is enforced here.
create function public.enforce_member_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.members where team_id = new.team_id) >= 15 then
    raise exception 'team_full' using hint = 'A team has at most 15 people.';
  end if;
  return new;
end;
$$;
create trigger members_limit before insert on public.members
  for each row execute function public.enforce_member_limit();

-- Clients may rename/recolour anyone (equals!), but only you can tick your own homework.
create function public.guard_member_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_client_request()
     and new.submitted_at is distinct from old.submitted_at
     and old.user_id is distinct from (select auth.uid()) then
    raise exception 'not_your_homework' using hint = 'Only the person themselves can mark homework done.';
  end if;
  new.email := lower(new.email);
  return new;
end;
$$;
create trigger members_guard before update on public.members
  for each row execute function public.guard_member_update();

create function public.lowercase_member_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := lower(btrim(new.email));
  return new;
end;
$$;
create trigger members_email_lower before insert on public.members
  for each row execute function public.lowercase_member_email();

-- created_by never changes.
create function public.guard_team_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := old.created_by;
  return new;
end;
$$;
create trigger teams_guard before update on public.teams
  for each row execute function public.guard_team_update();

-- Versions are assigned by the database: 1, 2, 3 ... per team.
create function public.assign_schedule_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.team_id::text));
  select coalesce(max(version), 0) + 1 into new.version
  from public.schedules where team_id = new.team_id;
  return new;
end;
$$;
create trigger schedules_version before insert on public.schedules
  for each row execute function public.assign_schedule_version();

-- Reviews: only on drafts. All approve -> schedule + team approved. Any "changes" -> rejected.
create function public.guard_review()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status public.schedule_status;
  v_team uuid;
begin
  select s.status, s.team_id into v_status, v_team from public.schedules s where s.id = new.schedule_id;
  if v_status is distinct from 'draft' then
    raise exception 'schedule_closed' using hint = 'Only draft schedules can be reviewed.';
  end if;
  if public.member_team_id(new.member_id) is distinct from v_team then
    raise exception 'wrong_team';
  end if;
  new.created_at := now();
  return new;
end;
$$;
create trigger reviews_guard before insert or update on public.reviews
  for each row execute function public.guard_review();

create function public.apply_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team uuid;
  v_members int;
  v_approvals int;
begin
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

  select count(*) into v_members from public.members where team_id = v_team;
  select count(*) into v_approvals from public.reviews
    where schedule_id = new.schedule_id and decision = 'approve';
  if v_approvals >= v_members then
    update public.schedules set status = 'approved' where id = new.schedule_id;
    update public.teams set status = 'approved' where id = v_team;
    perform public.log_activity(v_team, 'schedule.approved', jsonb_build_object('schedule_id', new.schedule_id));
  end if;
  return new;
end;
$$;
create trigger reviews_apply after insert or update on public.reviews
  for each row execute function public.apply_review();

-- ---------------------------------------------------------------------------
-- Activity triggers: every settings change is logged
-- ---------------------------------------------------------------------------

create function public.log_team_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_diff jsonb := public.jsonb_diff(to_jsonb(old), to_jsonb(new));
begin
  if v_diff <> '{}'::jsonb then
    perform public.log_activity(new.id, 'team.updated', jsonb_build_object('changed', v_diff));
  end if;
  return new;
end;
$$;
create trigger teams_activity after update on public.teams
  for each row execute function public.log_team_change();

create function public.log_settings_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix text := case tg_table_name when 'rule_instances' then 'rule' else 'holiday' end;
  v_diff jsonb;
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.team_id, v_prefix || '.added', jsonb_build_object('row', to_jsonb(new)));
    return new;
  elsif tg_op = 'DELETE' then
    perform public.log_activity(old.team_id, v_prefix || '.removed', jsonb_build_object('row', to_jsonb(old)));
    return old;
  end if;
  v_diff := public.jsonb_diff(to_jsonb(old), to_jsonb(new));
  if v_diff <> '{}'::jsonb then
    perform public.log_activity(new.team_id, v_prefix || '.updated', jsonb_build_object(
      'key', case when v_prefix = 'rule' then to_jsonb(new) -> 'template_id' else to_jsonb(new) -> 'date' end,
      'changed', v_diff));
  end if;
  return new;
end;
$$;
create trigger rule_instances_activity after insert or update or delete on public.rule_instances
  for each row execute function public.log_settings_change();
create trigger holidays_activity after insert or update or delete on public.holidays
  for each row execute function public.log_settings_change();

create function public.log_member_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_diff jsonb;
  v_safe text[] := array['invite_token_hash'];
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.team_id,
      case when new.user_id is null then 'member.invited' else 'member.joined' end,
      jsonb_build_object('member_id', new.id, 'name', new.name));
    return new;
  elsif tg_op = 'DELETE' then
    perform public.log_activity(old.team_id, 'member.removed',
      jsonb_build_object('member_id', old.id, 'name', old.name));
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
    v_safe || array['submitted_at', 'joined_at', 'user_id']);
  if v_diff <> '{}'::jsonb then
    perform public.log_activity(new.team_id, 'member.updated',
      jsonb_build_object('member_id', new.id, 'changed', v_diff));
  end if;
  return new;
end;
$$;
create trigger members_activity after insert or update or delete on public.members
  for each row execute function public.log_member_change();

create function public.log_schedule_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_activity(new.team_id, 'schedule.generated',
    jsonb_build_object('schedule_id', new.id, 'version', new.version));
  return new;
end;
$$;
create trigger schedules_activity after insert on public.schedules
  for each row execute function public.log_schedule_created();

-- ---------------------------------------------------------------------------
-- RPCs (call with supabase.rpc(...))
-- ---------------------------------------------------------------------------

-- Create a team and its first member (the signed-in user), atomically.
create function public.create_team(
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

-- Invite someone. Returns the raw token ONCE; put it in the invite link (/join/<token>).
create function public.invite_member(p_team_id uuid, p_name text, p_email text, p_color text default 'indigo')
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
  insert into public.members (team_id, name, email, color, invite_token_hash)
  values (p_team_id, btrim(p_name), lower(btrim(p_email)), p_color, public.hash_token(v_token))
  returning id into v_id;
  return query select v_id, v_token;
end;
$$;

-- New invite link for someone who hasn't joined yet (old link stops working).
create function public.reissue_invite(p_member_id uuid)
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
  update public.members set invite_token_hash = public.hash_token(v_token)
  where id = p_member_id and user_id is null;
  if not found then
    raise exception 'already_joined';
  end if;
  return v_token;
end;
$$;

-- What the invite interstitial shows ("Continue as Anna"). Callable signed-out.
create function public.invite_preview(p_token text)
returns table (team_id uuid, team_name text, team_year int, member_id uuid, member_name text,
               member_email text, member_color text, already_joined boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.name, t.year::int, m.id, m.name, m.email, m.color, m.user_id is not null
  from public.members m
  join public.teams t on t.id = m.team_id
  where m.invite_token_hash = public.hash_token(p_token);
$$;

-- Claim an invite as the signed-in user. The signed-in email must match the invite.
-- Idempotent for the same user. Returns the team id.
create function public.accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower((select auth.jwt()) ->> 'email');
  v_member public.members%rowtype;
begin
  if v_uid is null then
    raise exception 'not_signed_in';
  end if;
  select * into v_member from public.members where invite_token_hash = public.hash_token(p_token);
  if not found then
    raise exception 'invite_not_found';
  end if;
  if v_member.user_id = v_uid then
    return v_member.team_id;
  end if;
  if v_member.user_id is not null then
    raise exception 'invite_claimed';
  end if;
  if v_member.email is distinct from v_email then
    raise exception 'email_mismatch' using hint = 'Sign in with the address the invite was sent to.';
  end if;
  update public.members set user_id = v_uid, joined_at = now() where id = v_member.id;
  return v_member.team_id;
end;
$$;

-- New calendar subscription token for one of your own member rows. Revokes older ones.
create function public.rotate_feed_token(p_member_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := public.new_token();
begin
  if not public.is_own_member(p_member_id) then
    raise exception 'not_your_feed';
  end if;
  update public.calendar_feeds set revoked_at = now()
  where member_id = p_member_id and revoked_at is null;
  insert into public.calendar_feeds (member_id, token_hash) values (p_member_id, public.hash_token(v_token));
  return v_token;
end;
$$;

-- Lock down helper/trigger functions; expose only the RPCs.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_team_member(uuid) to authenticated;
grant execute on function public.current_member_id(uuid) to authenticated;
grant execute on function public.member_team_id(uuid) to authenticated;
grant execute on function public.is_own_member(uuid) to authenticated;
grant execute on function public.is_client_request() to anon, authenticated;
grant execute on function public.hash_token(text) to authenticated, service_role;
grant execute on function public.create_team(text, int, text, text, text, int, int, int, int, text) to authenticated;
grant execute on function public.invite_member(uuid, text, text, text) to authenticated;
grant execute on function public.reissue_invite(uuid) to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.rotate_feed_token(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Privileges (column-level where it matters) + row-level security
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;

grant select on public.teams to authenticated;
grant update (name, year, country, region, week_start, coverage_weekday, coverage_weekend,
              coverage_holiday, status) on public.teams to authenticated;

grant select, delete on public.members to authenticated;
grant update (name, color, submitted_at) on public.members to authenticated;

grant select, insert, update, delete on public.availability to authenticated;
grant select, insert, update, delete on public.holidays to authenticated;
grant select, insert, update, delete on public.rule_instances to authenticated;
grant select, insert on public.schedules to authenticated;
grant select, insert, update on public.reviews to authenticated;
grant select on public.calendar_feeds to authenticated;
grant update (revoked_at) on public.calendar_feeds to authenticated;
grant select, insert on public.activity to authenticated;

alter table public.teams enable row level security;
alter table public.members enable row level security;
alter table public.availability enable row level security;
alter table public.holidays enable row level security;
alter table public.rule_instances enable row level security;
alter table public.schedules enable row level security;
alter table public.reviews enable row level security;
alter table public.calendar_feeds enable row level security;
alter table public.activity enable row level security;

-- teams: created via create_team(); any member reads and edits settings.
create policy "members read their team" on public.teams
  for select to authenticated using (public.is_team_member(id));
create policy "members edit team settings" on public.teams
  for update to authenticated using (public.is_team_member(id)) with check (public.is_team_member(id));

-- members: invited via invite_member(); teammates read, rename, recolour, remove.
create policy "members read teammates" on public.members
  for select to authenticated using (public.is_team_member(team_id));
create policy "members edit teammates" on public.members
  for update to authenticated using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));
create policy "members remove teammates" on public.members
  for delete to authenticated using (public.is_team_member(team_id));

-- availability: everyone reads the team's, writes only their own.
create policy "members read team availability" on public.availability
  for select to authenticated using (public.is_team_member(public.member_team_id(member_id)));
create policy "members add own availability" on public.availability
  for insert to authenticated with check (public.is_own_member(member_id));
create policy "members change own availability" on public.availability
  for update to authenticated using (public.is_own_member(member_id)) with check (public.is_own_member(member_id));
create policy "members clear own availability" on public.availability
  for delete to authenticated using (public.is_own_member(member_id));

-- holidays and rules: team settings, any member.
create policy "members read holidays" on public.holidays
  for select to authenticated using (public.is_team_member(team_id));
create policy "members add holidays" on public.holidays
  for insert to authenticated with check (public.is_team_member(team_id));
create policy "members edit holidays" on public.holidays
  for update to authenticated using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));
create policy "members remove holidays" on public.holidays
  for delete to authenticated using (public.is_team_member(team_id));

create policy "members read rules" on public.rule_instances
  for select to authenticated using (public.is_team_member(team_id));
create policy "members add rules" on public.rule_instances
  for insert to authenticated with check (public.is_team_member(team_id));
create policy "members edit rules" on public.rule_instances
  for update to authenticated using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));
create policy "members remove rules" on public.rule_instances
  for delete to authenticated using (public.is_team_member(team_id));

-- schedules: any member may save a generated draft; status moves via review triggers.
create policy "members read schedules" on public.schedules
  for select to authenticated using (public.is_team_member(team_id));
create policy "members save drafts" on public.schedules
  for insert to authenticated with check (public.is_team_member(team_id) and status = 'draft');

-- reviews: read the team's, write only your own.
create policy "members read reviews" on public.reviews
  for select to authenticated using (
    public.is_team_member((select s.team_id from public.schedules s where s.id = schedule_id)));
create policy "members add own review" on public.reviews
  for insert to authenticated with check (public.is_own_member(member_id));
create policy "members change own review" on public.reviews
  for update to authenticated using (public.is_own_member(member_id)) with check (public.is_own_member(member_id));

-- calendar feeds: private to the person; created via rotate_feed_token().
create policy "members read own feeds" on public.calendar_feeds
  for select to authenticated using (public.is_own_member(member_id));
create policy "members revoke own feeds" on public.calendar_feeds
  for update to authenticated using (public.is_own_member(member_id)) with check (public.is_own_member(member_id));

-- activity: read the team's; the app may add rows only as yourself.
create policy "members read activity" on public.activity
  for select to authenticated using (public.is_team_member(team_id));
create policy "members log own activity" on public.activity
  for insert to authenticated with check (
    public.is_team_member(team_id) and member_id = public.current_member_id(team_id));

-- ---------------------------------------------------------------------------
-- Realtime (client <-> Supabase websockets; our Node server never holds a socket)
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.members, public.schedules, public.reviews, public.activity;
  end if;
end;
$$;
