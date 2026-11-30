-- Takes 011_realtime_only_pulses.sql back.
alter publication supabase_realtime add table public.wishes, public.reservations, public.messages;
