-- SCRUM-295: keep reopened blocks as history instead of deleting them.
-- Run once in the Supabase SQL Editor, after venue_blocks.sql.

begin;

alter table public.venue_blocks
  add column if not exists reopened_at timestamptz,
  add column if not exists reopened_by uuid references public.profiles (profile_id);

-- Reopened blocks no longer hold the slot, so the same time can be blocked again.
alter table public.venue_blocks drop constraint if exists venue_blocks_no_overlap;
alter table public.venue_blocks add constraint venue_blocks_no_overlap
  exclude using gist (venue_id with =, tstzrange(start_time, end_time) with &&)
  where (reopened_at is null);

commit;

-- Tell the Supabase API about the new columns straight away.
notify pgrst, 'reload schema';
