-- Tracks whether the website's email sending (Gmail) is working, so the admin
-- dashboard can show a warning instead of emails silently stopping.
create table if not exists public.email_health (
  id int primary key default 1 check (id = 1),
  last_success_at timestamptz,
  last_failure_at timestamptz,
  last_error text,
  failures_since_success int not null default 0
);
insert into public.email_health (id) values (1) on conflict (id) do nothing;

alter table public.email_health enable row level security;
drop policy if exists "Admins read email_health" on public.email_health;
create policy "Admins read email_health" on public.email_health
  for select to authenticated using (public.is_admin_user());
grant select on public.email_health to authenticated;
grant select, insert, update on public.email_health to service_role;

create or replace function public.record_email_result(p_ok boolean, p_error text default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.email_health set
    last_success_at = case when p_ok then now() else last_success_at end,
    last_failure_at = case when p_ok then last_failure_at else now() end,
    last_error = case when p_ok then null else left(coalesce(p_error, 'Unknown error'), 300) end,
    failures_since_success = case when p_ok then 0 else failures_since_success + 1 end
  where id = 1;
$$;
revoke all on function public.record_email_result(boolean, text) from public, anon, authenticated;
grant execute on function public.record_email_result(boolean, text) to service_role;
