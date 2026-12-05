-- Way back from 017_costs.sql. All pots and shares are gone afterwards; ideas and reservations stay as they are.
drop trigger if exists gifts_drop_pot on public.gifts;
drop table if exists public.shares;
drop table if exists public.pots;
drop function if exists public.pot_list();
drop function if exists public.pot_set(uuid, uuid, integer, boolean);
drop function if exists public.pot_delete(uuid);
drop function if exists public.share_join(uuid, uuid, boolean);
drop function if exists public.share_cents(uuid, uuid, integer);
drop function if exists public.share_settled(uuid, uuid, boolean);
drop function if exists private.pulse_share_rows();
drop function if exists private.pulse_pot_rows();
drop function if exists private.pulse_pots(uuid[], uuid[]);
drop function if exists private.drop_pot_of_gift();
drop function if exists private.pot_fits(uuid);
drop function if exists private.pot_unknown();
drop function if exists private.pot_payer(uuid);
drop function if exists private.sees_pot(uuid, uuid);
