-- Landing page: "Pro for bigger teams" email capture.
-- Written only by the server (service role) from a server action; nobody else can read or
-- write it. RLS is on with no policies, and privileges are granted explicitly.

create table public.waitlist (
  id         bigint generated always as identity primary key,
  email      text not null,
  source     text not null default 'landing',
  created_at timestamptz not null default now(),
  constraint waitlist_email_format
    check (length(email) <= 254 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);

-- One row per address, whatever the capitalisation.
create unique index waitlist_email_key on public.waitlist (lower(email));

alter table public.waitlist enable row level security;

revoke all on public.waitlist from anon, authenticated;
grant select, insert, delete on public.waitlist to service_role;
