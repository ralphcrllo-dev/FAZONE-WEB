-- Migration: Tier-0 Security, All-Ages Guardian/Consent, Unique Payment Refs, Portal OTP & Atomic Booking RPC
-- Run ONCE in Supabase SQL Editor. Idempotent & safe for existing bookings.

alter table public.bookings
  drop constraint if exists bookings_age_check,
  add constraint bookings_age_check check (age between 4 and 99);

alter table public.bookings
  add column if not exists guardian_name text not null default '',
  add column if not exists guardian_phone text not null default '',
  add column if not exists consent_accepted_at timestamptz,
  add column if not exists paymongo_checkout_id text,
  add column if not exists paymongo_payment_id text,
  add column if not exists paid_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists webhook_event_id text,
  add column if not exists portal_otp_hash text,
  add column if not exists portal_otp_expires_at timestamptz,
  add column if not exists portal_otp_attempts integer not null default 0,
  add column if not exists portal_otp_locked_until timestamptz,
  add column if not exists portal_otp_sent_at timestamptz;

alter table public.jump_logs
  add column if not exists coach_verified boolean not null default false;

alter table public.inquiries
  add column if not exists guardian_consent boolean not null default false,
  add column if not exists guardian_name text not null default '',
  add column if not exists guardian_phone text not null default '',
  add column if not exists consent_accepted_at timestamptz;

-- Ensure duplicate active manual payment references are rejected even under concurrent POSTs
create unique index if not exists idx_bookings_unique_payment_ref
  on public.bookings (lower(btrim(payment_reference)))
  where payment_method <> 'cash'
    and status not in ('CANCELLED', 'EXPIRED')
    and btrim(payment_reference) <> ''
    and payment_reference not in ('CASH_HOLD_FRONT_DESK', 'PAYMONGO_PENDING');

create or replace function public.create_booking_atomic(
  p_payload jsonb,
  p_max_capacity integer,
  p_mode text
)
returns setof public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slot_date date := (p_payload->>'slot_date')::date;
  v_slot_time text := p_payload->>'slot_time';
  v_program_id text := p_payload->>'program_id';
  v_email text := lower(btrim(coalesce(p_payload->>'email', '')));
  v_phone text := btrim(coalesce(p_payload->>'phone', ''));
  v_hold_count integer := 0;
  v_rental_conflict integer := 0;
  v_other_conflict integer := 0;
  v_same_count integer := 0;
  v_inserted public.bookings%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext(v_slot_date::text || ':' || v_slot_time));
  if v_email <> '' then
    perform pg_advisory_xact_lock(hashtext('hold:' || v_email));
  end if;

  select count(*) into v_hold_count
  from public.bookings
  where (lower(btrim(email)) = v_email or (v_phone <> '' and phone = v_phone))
    and status in ('PENDING_VERIFICATION', 'PENDING_PAYMENT')
    and not (status = 'PENDING_PAYMENT' and coalesce(expires_at, created_at + interval '25 minutes') < now());

  if v_hold_count >= 2 then
    raise exception 'FAZ_HOLD_LIMIT:You already have active pending reservations. Wait for coach verification or cancel an older booking first.';
  end if;

  if p_mode <> 'DIGITAL_PROGRAM' then
    select
      count(*) filter (where program_id in ('pickleball', 'halfcourt')),
      count(*) filter (where program_id <> v_program_id),
      count(*) filter (where program_id = v_program_id)
    into v_rental_conflict, v_other_conflict, v_same_count
    from public.bookings
    where slot_date = v_slot_date
      and slot_time = v_slot_time
      and status not in ('CANCELLED', 'EXPIRED')
      and not (status = 'PENDING_PAYMENT' and coalesce(expires_at, created_at + interval '25 minutes') < now());

    if v_rental_conflict > 0 then
      raise exception 'FAZ_SLOT_CONFLICT:Slot unavailable (Court rental booked). Pick another hour.';
    end if;

    if p_mode = 'COURT_RENTAL' and (v_other_conflict > 0 or v_same_count > 0) then
      raise exception 'FAZ_SLOT_CONFLICT:Slot unavailable (Coaching in session). Pick another hour.';
    end if;

    if v_other_conflict > 0 then
      raise exception 'FAZ_SLOT_CONFLICT:Slot unavailable (Another court session booked). Pick another hour.';
    end if;

    if v_same_count >= greatest(1, p_max_capacity) then
      raise exception 'FAZ_SLOT_FULL:Selected time slot is full. Pick another time slot.';
    end if;
  end if;

  begin
    insert into public.bookings (
      booking_number, payment_reference, program_id, program_name, slot_date, slot_time,
      athlete_name, age, guardian_consent, guardian_name, guardian_phone, consent_accepted_at,
      sport, phone, email, height_cm, weight_kg, standing_reach_cm,
      baseline_vertical_in, current_vertical_in, rim_status, takeoff_style, injury_notes,
      source_channel, social_handle, coach_id, payment_method,
      base_amount_php, fee_amount_php, total_amount_php, status,
      completed_drills, active_pain_track, morning_pain_score, expires_at
    )
    values (
      p_payload->>'booking_number',
      coalesce(p_payload->>'payment_reference', ''),
      v_program_id,
      p_payload->>'program_name',
      v_slot_date,
      v_slot_time,
      p_payload->>'athlete_name',
      (p_payload->>'age')::integer,
      coalesce((p_payload->>'guardian_consent')::boolean, false),
      coalesce(p_payload->>'guardian_name', ''),
      coalesce(p_payload->>'guardian_phone', ''),
      nullif(p_payload->>'consent_accepted_at', '')::timestamptz,
      p_payload->>'sport',
      v_phone,
      v_email,
      coalesce((p_payload->>'height_cm')::numeric, 0),
      coalesce((p_payload->>'weight_kg')::numeric, 0),
      coalesce((p_payload->>'standing_reach_cm')::numeric, 0),
      coalesce((p_payload->>'baseline_vertical_in')::numeric, 0),
      coalesce((p_payload->>'current_vertical_in')::numeric, 0),
      coalesce(p_payload->>'rim_status', ''),
      coalesce(p_payload->>'takeoff_style', 'Two-Foot Jumper'),
      coalesce(p_payload->>'injury_notes', ''),
      coalesce(p_payload->>'source_channel', 'web'),
      coalesce(p_payload->>'social_handle', ''),
      p_payload->>'coach_id',
      p_payload->>'payment_method',
      (p_payload->>'base_amount_php')::integer,
      coalesce((p_payload->>'fee_amount_php')::numeric, 0),
      (p_payload->>'total_amount_php')::numeric,
      coalesce(p_payload->>'status', 'PENDING_VERIFICATION'),
      coalesce(p_payload->'completed_drills', '[]'::jsonb),
      coalesce(p_payload->>'active_pain_track', 'healthy'),
      coalesce((p_payload->>'morning_pain_score')::integer, 0),
      nullif(p_payload->>'expires_at', '')::timestamptz
    )
    returning * into v_inserted;
  exception
    when unique_violation then
      if sqlerrm like '%idx_bookings_unique_payment_ref%' then
        raise exception 'FAZ_DUPLICATE_REF:This payment reference number is already linked to an active booking. Check your receipt or message our coaches.';
      end if;
      raise;
  end;

  if v_inserted.current_vertical_in > 0 then
    insert into public.jump_logs (
      booking_number, athlete_name, week_label, recorded_date,
      standing_reach_cm, vertical_inches, coach_id, coach_note, coach_verified
    ) values (
      v_inserted.booking_number,
      v_inserted.athlete_name,
      'W1',
      to_char(now() at time zone 'Asia/Manila', 'Mon FMDD'),
      v_inserted.standing_reach_cm,
      v_inserted.current_vertical_in,
      v_inserted.coach_id,
      'Self-reported baseline logged with booking (' || v_inserted.program_name || ').',
      false
    );
  end if;

  return next v_inserted;
end;
$$;

revoke all on function public.create_booking_atomic(jsonb, integer, text) from public, anon, authenticated;
grant execute on function public.create_booking_atomic(jsonb, integer, text) to service_role;
