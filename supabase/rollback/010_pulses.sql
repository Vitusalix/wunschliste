-- Takes 010_pulses.sql back. Nothing anyone typed is lost: pulses hold no content.
drop trigger wishes_pulse_insert on public.wishes;
drop trigger wishes_pulse_update on public.wishes;
drop trigger wishes_pulse_delete on public.wishes;
drop trigger reservations_pulse_insert on public.reservations;
drop trigger reservations_pulse_delete on public.reservations;
drop trigger messages_pulse_insert on public.messages;
drop trigger messages_pulse_update on public.messages;
drop trigger messages_pulse_delete on public.messages;
drop trigger persons_pulse on public.persons;

drop function private.pulse_wishes();
drop function private.pulse_reservations();
drop function private.pulse_messages();
drop function private.add_pulse();
drop function private.pulse(uuid[], uuid);

drop table public.pulses; -- leaves the publication by itself

-- Revoking on the table also clears the column rights.
revoke insert on public.wishes from authenticated;
grant insert on public.wishes to authenticated;
