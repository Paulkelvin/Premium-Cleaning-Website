-- Tips on invoices (#6) and appointment reminders (#7)
alter table public.bookings
  add column if not exists tip_amount numeric(10, 2) not null default 0,
  add column if not exists tip_percent numeric(5, 2),
  add column if not exists appointment_reminder_sent_at timestamptz;

-- Public non-PII summary for /pay-booking?booking=<uuid> so the tip calculator
-- can show exact 15% / 20% / custom totals before opening Square checkout.
create or replace function public.get_booking_payment_summary(p_booking uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec record;
begin
  select
    service_type,
    estimated_total,
    payment_method,
    payment_status,
    preferred_date,
    source,
    coalesce(tip_amount, 0) as tip_amount
  into rec
  from public.bookings
  where id = p_booking;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object(
    'found', true,
    'service_type', rec.service_type,
    'estimated_total', rec.estimated_total,
    'payment_method', rec.payment_method,
    'payment_status', rec.payment_status,
    'preferred_date', rec.preferred_date,
    'source', rec.source,
    'tip_amount', rec.tip_amount
  );
end;
$$;

revoke all on function public.get_booking_payment_summary(uuid) from public;
grant execute on function public.get_booking_payment_summary(uuid) to anon, authenticated;

-- Send tomorrow's reminders. Hourly through the day so late bookings are caught;
-- each booking is only ever reminded once.
create or replace function public.run_appointment_reminders()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  webhook_secret text;
begin
  select secret into webhook_secret from public.internal_webhook_config where id = 1;
  if webhook_secret is null then return; end if;
  perform net.http_post(
    url := 'https://hbacogyhftngwoxenttv.supabase.co/functions/v1/appointment-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', webhook_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function public.run_appointment_reminders() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'appointment-reminders') then
    perform cron.unschedule('appointment-reminders');
  end if;
  perform cron.schedule('appointment-reminders', '7 14-23 * * *', 'select public.run_appointment_reminders();');
end;
$$;
