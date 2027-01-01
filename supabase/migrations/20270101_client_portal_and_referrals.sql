-- #12 Client Account Portal & #14 Referral + Points Program

create table if not exists public.client_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  phone text,
  referral_code text unique not null,
  referred_by_code text,
  points_balance integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.client_profiles enable row level security;

drop policy if exists "Clients read own profile" on public.client_profiles;
create policy "Clients read own profile"
  on public.client_profiles for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (select 1 from public.admin_users au where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

drop policy if exists "Clients insert own profile" on public.client_profiles;
create policy "Clients insert own profile"
  on public.client_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id and points_balance = 0);

drop policy if exists "Clients update own profile details" on public.client_profiles;
create policy "Clients update own profile details"
  on public.client_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Points / credits history (read-only for clients; admins/service role award points)
create table if not exists public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points integer not null,
  reason text not null,
  booking_id uuid,
  created_at timestamptz not null default now()
);

alter table public.points_ledger enable row level security;

drop policy if exists "Clients read own points ledger" on public.points_ledger;
create policy "Clients read own points ledger"
  on public.points_ledger for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (select 1 from public.admin_users au where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

drop policy if exists "Admins manage points ledger" on public.points_ledger;
create policy "Admins manage points ledger"
  on public.points_ledger for all to authenticated
  using (exists (select 1 from public.admin_users au where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))))
  with check (exists (select 1 from public.admin_users au where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))));

-- Direct messaging between client and RS Cleaning Collective team
create table if not exists public.client_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sender_role text not null check (sender_role in ('client', 'team')),
  sender_name text,
  body text not null,
  created_at timestamptz not null default now()
);

alter table public.client_messages enable row level security;

drop policy if exists "Clients read own messages" on public.client_messages;
create policy "Clients read own messages"
  on public.client_messages for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (select 1 from public.admin_users au where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

drop policy if exists "Clients send own messages" on public.client_messages;
create policy "Clients send own messages"
  on public.client_messages for insert to authenticated
  with check ((select auth.uid()) = user_id and sender_role = 'client');

drop policy if exists "Admins send team messages" on public.client_messages;
create policy "Admins send team messages"
  on public.client_messages for insert to authenticated
  with check (
    sender_role = 'team'
    and exists (select 1 from public.admin_users au where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

-- Allow signed-in clients to view their own bookings & invoices by verified JWT email
drop policy if exists "Clients read own bookings by email" on public.bookings;
create policy "Clients read own bookings by email"
  on public.bookings for select to authenticated
  using (lower(coalesce(email, '')) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Track referral codes on quotes and bookings
alter table public.quote_requests
  add column if not exists referral_code_used text;

alter table public.bookings
  add column if not exists referral_code_used text;

create index if not exists idx_points_ledger_user_id on public.points_ledger(user_id);
create index if not exists idx_client_messages_user_id on public.client_messages(user_id);
create index if not exists idx_client_profiles_ref_code on public.client_profiles(referral_code);
