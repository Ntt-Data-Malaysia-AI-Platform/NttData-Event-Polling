-- =============================================================================
-- LivePulse – race-free question ordering
-- admin_save_question computed the new question's position before the insert
-- trigger took its per-event lock, so two overlapping requests (for example a
-- slow connection releasing several submissions at once) could both get the
-- same position and then display in arbitrary order. The position is now
-- assigned inside the lock, so concurrent inserts always append in sequence.
-- =============================================================================

create or replace function public.questions_limit()
returns trigger
language plpgsql
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.event_id::text, 10));
  if (select count(*) from public.questions where event_id = new.event_id) >= 10 then
    raise exception 'max_questions_reached';
  end if;
  -- Append at the end. Evaluated under the lock above, so it is race-free.
  new.position := coalesce((select max(position) + 1 from public.questions where event_id = new.event_id), 0);
  return new;
end;
$$;

revoke all on function public.questions_limit() from public, anon, authenticated;
