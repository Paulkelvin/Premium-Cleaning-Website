-- #15 Team calendar & job assignment
create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  role text,
  email text,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.team_members enable row level security;

drop policy if exists "Admins manage team members" on public.team_members;
create policy "Admins manage team members"
  on public.team_members
  for all
  to authenticated
  using (
    exists (
      select 1 from public.admin_users au
      where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  )
  with check (
    exists (
      select 1 from public.admin_users au
      where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

insert into public.team_members (name, role, email)
values
  ('Ryann Sargent', 'Founder & Owner', 'ryann@rslegalcollective.com'),
  ('Nikki Hare', 'Field Operations Manager', null),
  ('Jamilla Abdul-Muhaimin', 'Operations Coordinator', null)
on conflict (name) do nothing;

alter table public.bookings
  add column if not exists assigned_cleaner text,
  add column if not exists assigned_cleaner_email text,
  add column if not exists assigned_notified_at timestamptz;
