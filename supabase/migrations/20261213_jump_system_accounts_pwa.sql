-- Migration: FA Zone Jump Performance System, Athlete Accounts & Dual Online/Offline PWA Sync
-- Safe & idempotent for existing FA Zone Supabase databases.

create extension if not exists "pgcrypto";

create table if not exists public.athlete_accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  full_name text not null,
  age integer not null check (age between 4 and 99),
  phone text not null default '',
  guardian_consent boolean not null default false,
  guardian_name text not null default '',
  guardian_phone text not null default '',
  consent_accepted_at timestamptz,
  has_paid_access boolean not null default false,
  paid_program_id text,
  paid_at timestamptz,
  reset_otp_hash text,
  reset_otp_expires_at timestamptz,
  reset_otp_attempts integer not null default 0,
  reset_otp_locked_until timestamptz,
  reset_otp_sent_at timestamptz,
  training_state jsonb not null default '{}'::jsonb,
  recovery_state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_athlete_accounts_email_lower
  on public.athlete_accounts (lower(btrim(email)));

alter table public.bookings
  add column if not exists account_id uuid references public.athlete_accounts(id) on delete set null;

create index if not exists idx_bookings_account_id
  on public.bookings (account_id)
  where account_id is not null;

-- Relax youth athlete weight floor to match age 4-99 support
alter table public.bookings
  drop constraint if exists bookings_weight_kg_check;
alter table public.bookings
  add constraint bookings_weight_kg_check check (weight_kg = 0 or weight_kg between 15 and 200);

-- Update create_booking_atomic RPC to persist optional account_id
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
      booking_number, account_id, payment_reference, program_id, program_name, slot_date, slot_time,
      athlete_name, age, guardian_consent, guardian_name, guardian_phone, consent_accepted_at,
      sport, phone, email, height_cm, weight_kg, standing_reach_cm,
      baseline_vertical_in, current_vertical_in, rim_status, takeoff_style, injury_notes,
      source_channel, social_handle, coach_id, payment_method,
      base_amount_php, fee_amount_php, total_amount_php, status,
      completed_drills, active_pain_track, morning_pain_score, expires_at
    )
    values (
      p_payload->>'booking_number',
      nullif(p_payload->>'account_id', '')::uuid,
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

-- Upsert single flagship jump performance pass & soft-deactivate retired listings
insert into public.programs (id, name, mode, price_centavos, duration_label, max_capacity, included_gym_credits, lead_coach, is_active)
values
  ('jump-foundation', 'FA Zone Jump Performance System', 'DIGITAL_PROGRAM', 49900, 'Beginner, Intermediate & Advanced (4 Wks/Tier)', 999, 0, 'flight', true)
on conflict (id) do update set
  name = excluded.name,
  mode = excluded.mode,
  price_centavos = excluded.price_centavos,
  duration_label = excluded.duration_label,
  max_capacity = excluded.max_capacity,
  included_gym_credits = excluded.included_gym_credits,
  lead_coach = excluded.lead_coach,
  is_active = excluded.is_active;

update public.programs
set is_active = false
where id <> 'jump-foundation'
  and is_active = true;

-- Backfill existing paid bookings to matching athlete_accounts if registered
update public.athlete_accounts a
set
  has_paid_access = true,
  paid_program_id = coalesce(a.paid_program_id, b.program_id),
  paid_at = coalesce(a.paid_at, b.paid_at, b.created_at),
  updated_at = now()
from public.bookings b
where lower(btrim(b.email)) = lower(btrim(a.email))
  and b.status in ('PAID_CONFIRMED', 'CHECKED_IN')
  and a.has_paid_access = false;

-- Strict RLS & zero direct anon/authenticated access to private accounts
alter table public.athlete_accounts enable row level security;
revoke all on public.athlete_accounts from public, anon, authenticated;
revoke all on function public.create_booking_atomic(jsonb, integer, text) from public, anon, authenticated;
grant execute on function public.create_booking_atomic(jsonb, integer, text) to service_role;
