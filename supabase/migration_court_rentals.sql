-- Run this migration ONCE in Supabase SQL Editor if you already executed schema.sql earlier.
-- It safely adds Court Rental support (Pickleball & Basketball Half-Court) without dropping data.

alter table public.programs
  drop constraint if exists programs_mode_check;

alter table public.programs
  add constraint programs_mode_check
  check (mode in ('FACILITY_SESSION', 'DIGITAL_PROGRAM', 'HYBRID_PASS', 'COURT_RENTAL'));

alter table public.bookings
  drop constraint if exists bookings_height_cm_check,
  drop constraint if exists bookings_weight_kg_check,
  drop constraint if exists bookings_standing_reach_cm_check;

alter table public.bookings
  alter column height_cm set default 0,
  alter column weight_kg set default 0,
  alter column standing_reach_cm set default 0,
  add constraint bookings_height_cm_check check (height_cm = 0 or height_cm between 100 and 240),
  add constraint bookings_weight_kg_check check (weight_kg = 0 or weight_kg between 25 and 200),
  add constraint bookings_standing_reach_cm_check check (standing_reach_cm = 0 or standing_reach_cm between 120 and 320);

insert into public.programs (id, name, mode, price_centavos, duration_label, max_capacity, included_gym_credits, lead_coach, is_active)
values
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
