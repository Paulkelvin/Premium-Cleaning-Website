-- Tips on invoices (#6), Standard Clean walkthrough rule (#5), and Appointment Reminders (#7)
alter table public.bookings
  add column if not exists tip_amount numeric(10, 2) not null default 0,
  add column if not exists tip_percent numeric(5, 2),
  add column if not exists appointment_reminder_sent_at timestamptz,
  add column if not exists prior_deep_clean_or_walkthrough boolean;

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
    'tip_amount', rec.tip_amount
  );
end;
$$;

revoke all on function public.get_booking_payment_summary(uuid) from public;
grant execute on function public.get_booking_payment_summary(uuid) to anon, authenticated;
