-- Contract v1.1: per-date coverage overrides.
--
-- teams.coverage_* say how many people each kind of day needs (weekday / weekend /
-- holiday). An override pins one date to a different number, e.g. "nobody on Dec 31" or
-- "two people on the conference week". days[].required in the solve request is the
-- override when there is one, else the team's number for that kind of day. One-click
-- conflict fixes of the form { kind: "coverage", dates, required } write here.
--
-- Access: team settings, like holidays (any member reads and edits). Every change writes an
-- activity row: coverage.added / coverage.updated / coverage.removed.

create table public.coverage_overrides (
  team_id uuid not null references public.teams (id) on delete cascade,
  date date not null,
  required smallint not null check (required between 0 and 15),
  primary key (team_id, date)
);
comment on table public.coverage_overrides is
  'People needed on one date, overriding teams.coverage_* for that day.';

create function public.log_coverage_override_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_diff jsonb;
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.team_id, 'coverage.added', jsonb_build_object('row', to_jsonb(new)));
    return new;
  elsif tg_op = 'DELETE' then
    perform public.log_activity(old.team_id, 'coverage.removed', jsonb_build_object('row', to_jsonb(old)));
    return old;
  end if;
  v_diff := public.jsonb_diff(to_jsonb(old), to_jsonb(new));
  if v_diff <> '{}'::jsonb then
    perform public.log_activity(new.team_id, 'coverage.updated', jsonb_build_object(
      'key', to_jsonb(new) -> 'date', 'changed', v_diff));
  end if;
  return new;
end;
$$;
create trigger coverage_overrides_activity after insert or update or delete on public.coverage_overrides
  for each row execute function public.log_coverage_override_change();

revoke all on public.coverage_overrides from anon, authenticated;
grant select, insert, update, delete on public.coverage_overrides to authenticated;
alter table public.coverage_overrides enable row level security;

create policy "members read coverage overrides" on public.coverage_overrides
  for select to authenticated using (public.is_team_member(team_id));
create policy "members add coverage overrides" on public.coverage_overrides
  for insert to authenticated with check (public.is_team_member(team_id));
create policy "members edit coverage overrides" on public.coverage_overrides
  for update to authenticated using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));
create policy "members remove coverage overrides" on public.coverage_overrides
  for delete to authenticated using (public.is_team_member(team_id));

revoke execute on function public.log_coverage_override_change() from public, anon, authenticated;
