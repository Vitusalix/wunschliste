-- Run after the app that follows `pulses` is live. From then on nobody gets to see DELETE events of these tables.
-- Older app versions that are still open reload once a minute instead of at once.
alter publication supabase_realtime drop table public.wishes, public.reservations, public.messages;
