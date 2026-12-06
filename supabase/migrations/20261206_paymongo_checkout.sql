-- Migration: PayMongo Hosted Checkout + Webhook reconciliation columns + slot expiry index
-- Run ONCE in Supabase SQL Editor before switching Vercel env PAYMENT_MODE=paymongo.
-- Safe and idempotent; existing manual QR Ph / Cash Hold bookings stay intact without interruption.

alter table public.bookings
  add column if not exists paymongo_checkout_id text,
  add column if not exists paymongo_payment_id text,
  add column if not exists paid_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists webhook_event_id text;

alter table public.bookings
  drop constraint if exists bookings_payment_method_check,
  add constraint bookings_payment_method_check
  check (payment_method in ('qrph', 'dob', 'maya', 'gcash', 'card', 'cash'));

alter table public.bookings
  drop constraint if exists bookings_status_check,
  add constraint bookings_status_check
  check (status in ('PENDING_VERIFICATION', 'PENDING_PAYMENT', 'PAID_CONFIRMED', 'CASH_HOLD', 'CHECKED_IN', 'CANCELLED', 'EXPIRED'));

drop index if exists idx_bookings_slot_lookup;
create index if not exists idx_bookings_slot_lookup
  on public.bookings (program_id, slot_date, slot_time)
  where status not in ('CANCELLED', 'EXPIRED');

create index if not exists idx_bookings_paymongo_checkout
  on public.bookings (paymongo_checkout_id)
  where paymongo_checkout_id is not null;

create unique index if not exists idx_bookings_webhook_event
  on public.bookings (webhook_event_id)
  where webhook_event_id is not null;
