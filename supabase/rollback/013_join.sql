-- Takes 013_join.sql back. Invitation links for a circle stop working and waiting requests are gone;
-- people who were already let in stay, with their personal links.
drop function public.join_ask(text, text), public.join_status(), public.join_cancel(), public.join_finish(text),
  public.admin_join_open(uuid, text), public.admin_join_close(uuid), public.admin_join_list(),
  public.admin_join_accept(uuid, uuid), public.admin_join_decline(uuid);
drop function private.require_circle(uuid), private.pulse_admins(uuid), private.person_is_free(uuid),
  private.is_waiting(private.join_requests);
drop table private.join_requests, private.join_links;
