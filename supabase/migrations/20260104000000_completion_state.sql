-- =============================================================================
-- LivePulse – audience completion state
-- Extends get_audience_state so the phone can show a "you have completed all
-- questions" screen after the last question is answered:
--   question.is_last          this is the last (non-archived) question
--   question.total_questions  number of non-archived questions
--   completed                 the attendee has answered the last question
--   recap                     the attendee's own answers per question (only when completed)
--   me.name                   the attendee's name (null for anonymous events)
-- Purely additive: older clients ignore the new keys.
-- =============================================================================

create or replace function public.get_audience_state(p_event_id uuid, p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  e         public.events;
  pid       uuid;
  q         public.questions;
  num       int;
  total     int;
  last_q    uuid;
  done      boolean := false;
  is_open   boolean;
  opts      jsonb;
  mine      jsonb;
  res       jsonb;
  recap     jsonb := null;
  who       jsonb;
  qjson     jsonb := null;
begin
  select * into e from public.events where id = p_event_id;
  if not found then
    raise exception 'event_not_found';
  end if;

  select id into pid from public.participants
   where event_id = p_event_id and participant_token_hash = public.hash_token(p_token);
  if pid is null then
    raise exception 'not_joined';
  end if;

  select count(*)::int into total from public.questions where event_id = p_event_id and status <> 'archived';
  select id into last_q from public.questions
   where event_id = p_event_id and status <> 'archived'
   order by position desc, created_at desc limit 1;
  done := last_q is not null
          and exists (select 1 from public.votes where participant_id = pid and question_id = last_q);

  select jsonb_build_object('name', full_name) into who from public.participants where id = pid;

  if e.status = 'live' then
    select * into q from public.questions
     where event_id = p_event_id and is_active and status <> 'archived' limit 1;
    if found then
      select count(*)::int into num from public.questions x
       where x.event_id = p_event_id and (x.position, x.created_at) <= (q.position, q.created_at);
      is_open := q.voting_open and (q.voting_ends_at is null or q.voting_ends_at > now());
      select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'option_text', o.option_text) order by o.display_order), '[]'::jsonb)
        into opts from public.answer_options o where o.question_id = q.id;
      select coalesce(jsonb_agg(v.option_id), '[]'::jsonb)
        into mine from public.votes v where v.question_id = q.id and v.participant_id = pid;
      res := case when q.results_visible then public._results_json(q.id) else null end;
      qjson := jsonb_build_object(
        'id', q.id, 'number', num, 'question_text', q.question_text, 'description', q.description,
        'question_type', q.question_type, 'max_selections', q.max_selections,
        'voting_open', is_open, 'voting_ends_at', q.voting_ends_at,
        'options', opts, 'my_option_ids', mine, 'has_voted', jsonb_array_length(mine) > 0,
        'results_visible', q.results_visible, 'results', res,
        'is_last', (q.id = last_q), 'total_questions', total);
    end if;
  end if;

  if done then
    select coalesce(jsonb_agg(jsonb_build_object(
             'number', t.num, 'question_text', t.question_text, 'answers', t.answers
           ) order by t.position, t.created_at), '[]'::jsonb)
      into recap
      from (
        select qq.position, qq.created_at, qq.question_text,
               (select count(*)::int from public.questions z
                 where z.event_id = p_event_id and (z.position, z.created_at) <= (qq.position, qq.created_at)) as num,
               (select jsonb_agg(jsonb_build_object('option_text', o.option_text, 'idx', o.display_order) order by o.display_order)
                  from public.votes v join public.answer_options o on o.id = v.option_id
                 where v.participant_id = pid and v.question_id = qq.id) as answers
          from public.questions qq
         where qq.event_id = p_event_id and qq.status <> 'archived'
           and exists (select 1 from public.votes v where v.participant_id = pid and v.question_id = qq.id)
      ) t;
  end if;

  return jsonb_build_object(
    'event', jsonb_build_object('id', e.id, 'event_name', e.event_name, 'description', e.description, 'status', e.status),
    'server_time', now(),
    'question', qjson,
    'me', who,
    'completed', done,
    'total_questions', total,
    'recap', recap);
end;
$$;

revoke all on function public.get_audience_state(uuid, text) from public, anon, authenticated;
grant execute on function public.get_audience_state(uuid, text) to anon, authenticated;
