-- 028: a push to the admins for new feedback, besides the mail (021), because mails can end up in spam.
-- Like the mail: the device that wrote the ticket asks notify right after feedback_send, once per ticket.
-- The mail keeps its own mark (mailed_at); the push gets its own, so neither takes the other's turn.
-- Only a fresh ticket (10 minutes, as for chat pushes), so old tickets never cause a push.

alter table public.feedback add column pushed_at timestamptz;

-- Called as the device that wrote it: its kind once for an own fresh ticket, otherwise nothing.
create function public.feedback_push_take(ticket uuid) returns text
language sql security definer set search_path = '' as $$
  update public.feedback f set pushed_at = now()
  where f.id = ticket and f.person_id = private.me() and f.pushed_at is null
    and f.created_at > now() - interval '10 minutes'
  returning f.kind
$$;

revoke all on function public.feedback_push_take(uuid) from public, anon, authenticated;
grant execute on function public.feedback_push_take(uuid) to authenticated;
