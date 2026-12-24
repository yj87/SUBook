-- SCRUM-293 / SCRUM-294: time slots that MPP admins have blocked.
-- Run once in the Supabase SQL Editor before using "Block slot".

create extension if not exists btree_gist with schema extensions;

create table public.venue_blocks (
  block_id   uuid primary key default gen_random_uuid(),
  venue_id   uuid not null references public.venues (venue_id),
  start_time timestamptz not null,
  end_time   timestamptz not null,
  reason     text not null check (char_length(trim(reason)) between 1 and 500),
  blocked_by uuid not null references public.profiles (profile_id),
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  -- The same venue can't be blocked twice for overlapping times,
  -- even if two admins press the button together.
  constraint venue_blocks_no_overlap
    exclude using gist (venue_id with =, tstzrange(start_time, end_time) with &&)
);

-- Only the backend may read or write blocks.
alter table public.venue_blocks enable row level security;
revoke all on public.venue_blocks from anon, authenticated;
grant select, insert, update, delete on public.venue_blocks to service_role;
