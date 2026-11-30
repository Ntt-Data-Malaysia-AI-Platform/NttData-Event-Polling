-- =============================================================================
-- LivePulse – guided "run the poll" flow
--   1. admin_start_question  : activate a question, open voting for N seconds
--                              (default 30) and hide results while voting.
--   2. admin_reveal_results  : stop voting and show results to everyone.
--   3. server_time           : lets browsers correct their clock for countdowns.
-- Only touches LivePulse functions; safe to run after 20260101000000_livepulse_init.sql
-- =============================================================================

create or replace function public.server_time()
returns timestamptz
language sql stable
as $$ select now(); $$;

create or replace function public.admin_start_question(p_question_id uuid, p_seconds int default 30)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  q    public.questions;
  secs int;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into q from public.questions where id = p_question_id;
  if not found then raise exception 'question_not_found'; end if;
  if q.status = 'archived' then raise exception 'question_archived'; end if;

  secs := coalesce(q.voting_duration_seconds, p_seconds, 30);

  update public.questions set is_active = false, voting_open = false
   where event_id = q.event_id and is_active and id <> q.id;

  update public.questions set
    is_active       = true,
    voting_open     = true,
    results_visible = false,
    voting_ends_at  = now() + make_interval(secs => secs)
  where id = q.id;
end;
$$;

create or replace function public.admin_reveal_results(p_question_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare q public.questions;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into q from public.questions where id = p_question_id;
  if not found then raise exception 'question_not_found'; end if;
  if q.status = 'archived' then raise exception 'question_archived'; end if;

  update public.questions set
    is_active       = true,
    voting_open     = false,
    voting_ends_at  = null,
    results_visible = true
  where id = q.id;
end;
$$;

revoke all on function
  public.server_time(),
  public.admin_start_question(uuid, int),
  public.admin_reveal_results(uuid)
  from public, anon, authenticated;

grant execute on function public.server_time() to anon, authenticated;
grant execute on function public.admin_start_question(uuid, int) to authenticated;
grant execute on function public.admin_reveal_results(uuid) to authenticated;
