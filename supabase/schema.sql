-- FA Zone Production Database Schema (Supabase / PostgreSQL)
-- Hardened for RLS + Server-Only PII Access (Vercel /api/* uses SERVICE_ROLE_KEY)
-- Coaches: Coach Flight Albiso, Coach Ralph Carillo, Coach Chen Mendoza

create extension if not exists "pgcrypto";

create table if not exists public.programs (
  id text primary key,
  name text not null,
  mode text not null check (mode in ('FACILITY_SESSION', 'DIGITAL_PROGRAM', 'HYBRID_PASS', 'COURT_RENTAL')),
  price_centavos integer not null,
  duration_label text not null,
  max_capacity integer not null default 2,
  included_gym_credits integer not null default 1,
  lead_coach text not null check (lead_coach in ('flight', 'ralph', 'chen')),
  is_active boolean not null default true
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_number text not null unique,
  payment_reference text not null default '',
  program_id text not null references public.programs(id),
  program_name text not null,
  slot_date date not null,
  slot_time text not null,
  athlete_name text not null,
  age integer not null check (age between 4 and 99),
  guardian_consent boolean not null default false,
  guardian_name text not null default '',
  guardian_phone text not null default '',
  consent_accepted_at timestamptz,
  sport text not null,
  phone text not null,
  email text not null,
  height_cm numeric(5,1) not null default 0 check (height_cm = 0 or height_cm between 100 and 240),
  weight_kg numeric(5,1) not null default 0 check (weight_kg = 0 or weight_kg between 25 and 200),
  standing_reach_cm numeric(5,1) not null default 0 check (standing_reach_cm = 0 or standing_reach_cm between 120 and 320),
  baseline_vertical_in numeric(4,1) not null default 0,
  current_vertical_in numeric(4,1) not null default 0,
  rim_status text not null default '',
  takeoff_style text not null default 'Two-Foot Jumper',
  injury_notes text not null default '',
  source_channel text not null default 'web' check (source_channel in ('messenger', 'instagram', 'tiktok', 'facebook', 'walkin', 'web')),
  social_handle text not null default '',
  coach_id text not null check (coach_id in ('flight', 'ralph', 'chen')),
  payment_method text not null check (payment_method in ('qrph', 'dob', 'maya', 'gcash', 'card', 'cash')),
  base_amount_php integer not null check (base_amount_php >= 0),
  fee_amount_php numeric(10,2) not null default 0,
  total_amount_php numeric(10,2) not null check (total_amount_php >= 0),
  status text not null default 'PENDING_VERIFICATION' check (
    status in ('PENDING_VERIFICATION', 'PENDING_PAYMENT', 'PAID_CONFIRMED', 'CASH_HOLD', 'CHECKED_IN', 'CANCELLED', 'EXPIRED')
  ),
  completed_drills jsonb not null default '[]'::jsonb,
  active_pain_track text not null default 'healthy' check (active_pain_track in ('healthy', 'patellar', 'achilles')),
  morning_pain_score integer not null default 0 check (morning_pain_score between 0 and 10),
  paymongo_checkout_id text,
  paymongo_payment_id text,
  paid_at timestamptz,
  expires_at timestamptz,
  webhook_event_id text,
  portal_otp_hash text,
  portal_otp_expires_at timestamptz,
  portal_otp_attempts integer not null default 0,
  portal_otp_locked_until timestamptz,
  portal_otp_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_bookings_slot_lookup
  on public.bookings (program_id, slot_date, slot_time)
  where status not in ('CANCELLED', 'EXPIRED');

create index if not exists idx_bookings_paymongo_checkout
  on public.bookings (paymongo_checkout_id)
  where paymongo_checkout_id is not null;

create unique index if not exists idx_bookings_webhook_event
  on public.bookings (webhook_event_id)
  where webhook_event_id is not null;

create unique index if not exists idx_bookings_unique_payment_ref
  on public.bookings (lower(btrim(payment_reference)))
  where payment_method <> 'cash'
    and status not in ('CANCELLED', 'EXPIRED')
    and btrim(payment_reference) <> ''
    and payment_reference not in ('CASH_HOLD_FRONT_DESK', 'PAYMONGO_PENDING');

create table if not exists public.jump_logs (
  id uuid primary key default gen_random_uuid(),
  booking_number text not null references public.bookings(booking_number) on delete cascade,
  athlete_name text not null,
  week_label text not null,
  recorded_date text not null,
  standing_reach_cm numeric(5,1) not null,
  vertical_inches numeric(4,1) not null check (vertical_inches between 6 and 60),
  coach_id text not null check (coach_id in ('flight', 'ralph', 'chen')),
  coach_note text not null default '',
  coach_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.video_submissions (
  id uuid primary key default gen_random_uuid(),
  booking_number text not null references public.bookings(booking_number) on delete cascade,
  athlete_name text not null,
  clip_title text not null,
  video_url_or_note text not null,
  coach_id text not null check (coach_id in ('flight', 'ralph', 'chen')),
  coach_feedback text not null default '',
  status text not null default 'PENDING_REVIEW' check (status in ('PENDING_REVIEW', 'REVIEWED')),
  submitted_at text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  age text not null default '',
  guardian_consent boolean not null default false,
  guardian_name text not null default '',
  guardian_phone text not null default '',
  consent_accepted_at timestamptz,
  phone text not null default '',
  email text not null default '',
  source_channel text not null default 'web' check (source_channel in ('messenger', 'instagram', 'tiktok', 'facebook', 'walkin', 'web')),
  social_handle text not null default '',
  interest text not null,
  message text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

-- Atomic slot check + duplicate payment ref + hold limit RPC (eliminates double-booking race)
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

-- Seed FA Zone Programs & Court Rentals
insert into public.programs (id, name, mode, price_centavos, duration_label, max_capacity, included_gym_credits, lead_coach, is_active)
values
  ('assessment', 'Vertical Jump & Reach Assessment', 'FACILITY_SESSION', 50000, '60 min', 2, 1, 'flight', true),
  ('training', 'First-Dunk & Rim Attack Clinic', 'FACILITY_SESSION', 120000, '90 min', 2, 1, 'ralph', true),
  ('private', '1-on-1 Private Flight Coaching', 'FACILITY_SESSION', 200000, '60 min', 1, 1, 'chen', true),
  ('digital', '8-Week Built-In Digital Jump Program', 'DIGITAL_PROGRAM', 149900, '8 Weeks Self-Paced', 99, 0, 'ralph', true),
  ('hybrid', '8-Week Hybrid Flight Pass', 'HYBRID_PASS', 349900, '8 Weeks + 4 Gym Sessions', 2, 4, 'flight', true),
  ('pickleball', 'Pickleball Court Rental', 'COURT_RENTAL', 30000, '60 min · 5–10 Players', 1, 0, 'flight', true),
  ('halfcourt', 'Basketball Half-Court Rental', 'COURT_RENTAL', 30000, '60 min · Up to 8 Players (₱50/head walk-in)', 1, 0, 'ralph', true)
on conflict (id) do update set
  name = excluded.name,
  mode = excluded.mode,
  price_centavos = excluded.price_centavos,
  duration_label = excluded.duration_label,
  max_capacity = excluded.max_capacity,
  included_gym_credits = excluded.included_gym_credits,
  lead_coach = excluded.lead_coach,
  is_active = excluded.is_active;

-- STRICT SECURITY: Enable RLS on ALL tables with ZERO public/anon access to private rows.
-- Vercel /api/* endpoints authenticate with SUPABASE_SERVICE_ROLE_KEY on the server only.
alter table public.programs enable row level security;
alter table public.bookings enable row level security;
alter table public.jump_logs enable row level security;
alter table public.video_submissions enable row level security;
alter table public.inquiries enable row level security;

drop policy if exists "Public can read active programs" on public.programs;
create policy "Public can read active programs"
  on public.programs for select
  to anon, authenticated
  using (is_active = true);

-- Explicitly revoke direct anon access to private PII tables & booking RPC
revoke all on public.bookings from anon, authenticated;
revoke all on public.jump_logs from anon, authenticated;
revoke all on public.video_submissions from anon, authenticated;
revoke all on public.inquiries from anon, authenticated;
revoke all on function public.create_booking_atomic(jsonb, integer, text) from public, anon, authenticated;
grant execute on function public.create_booking_atomic(jsonb, integer, text) to service_role;
