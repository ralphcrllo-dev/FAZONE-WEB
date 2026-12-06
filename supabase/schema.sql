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
  age integer not null check (age between 5 and 85),
  guardian_consent boolean not null default false,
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
  phone text not null default '',
  email text not null default '',
  source_channel text not null default 'web' check (source_channel in ('messenger', 'instagram', 'tiktok', 'facebook', 'walkin', 'web')),
  social_handle text not null default '',
  interest text not null,
  message text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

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

-- Explicitly revoke direct anon access to private PII tables
revoke all on public.bookings from anon, authenticated;
revoke all on public.jump_logs from anon, authenticated;
revoke all on public.video_submissions from anon, authenticated;
revoke all on public.inquiries from anon, authenticated;
