-- Contract v1.2: painting closes once a schedule is out for review.
--
-- While a team's status is anything but 'collecting' (a draft is in review, or the
-- schedule is approved), people can't change their availability or their "Homework done"
-- tick. A change request sets the team back to 'collecting', which reopens both. The app
-- shows the same lock (the painter goes read-only); this makes it hold for any client.
--
-- Only client requests are checked (the service role, e.g. the seed script, may write);
-- the function runs as the caller so is_client_request() sees who is asking.
-- Rows removed because their member or team is being deleted are never blocked.

create function public.guard_collecting()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_team uuid;
  v_status public.team_status;
begin
  if not public.is_client_request() then
    return coalesce(new, old);
  end if;

  if tg_table_name = 'members' then
    if new.submitted_at is not distinct from old.submitted_at then
      return new;
    end if;
    v_team := new.team_id;
  else
    select m.team_id into v_team
    from public.members m
    where m.id = case when tg_op = 'DELETE' then old.member_id else new.member_id end;
  end if;

  select t.status into v_status from public.teams t where t.id = v_team;
  -- No team (or member) any more: a cascade from a delete. Let it through.
  if v_status is not null and v_status <> 'collecting' then
    raise exception 'team_locked'
      using hint = 'Painting is closed while a schedule is in review or approved.';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger availability_collecting before insert or update or delete on public.availability
  for each row execute function public.guard_collecting();

create trigger members_collecting before update of submitted_at on public.members
  for each row execute function public.guard_collecting();

-- A change request reopens painting: the team goes back to 'collecting' in the same
-- transaction as the review (apply_review rejects the schedule), whoever wrote the row.
create function public.reopen_on_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.teams t set status = 'collecting'
  from public.schedules s
  where s.id = new.schedule_id and t.id = s.team_id and t.status <> 'collecting';
  return new;
end;
$$;

create trigger reviews_reopen after insert or update of decision on public.reviews
  for each row when (new.decision = 'changes') execute function public.reopen_on_changes();
