-- =============================================================================
-- LivePulse – initial schema
-- Run in the Supabase SQL editor (or `supabase db push`).
--
-- Security model
--   * Browsers only ever hold the public anon key.
--   * Tables are closed to `anon`. Admins (profiles.role = 'admin') get full
--     access through Row Level Security.
--   * The audience talks to the database exclusively through SECURITY DEFINER
--     RPC functions that validate the event, access code, participant token,
--     question state and selection count inside a single transaction.
--   * Participant tokens are random values generated in the browser; only their
--     SHA-256 hash is stored (participants.participant_token_hash).
--   * Access codes are stored as bcrypt hashes (events.access_code_hash).
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table public.profiles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null unique references auth.users (id) on delete cascade,
  full_name   text,
  role        text not null default 'viewer' check (role in ('admin', 'viewer')),
  created_at  timestamptz not null default now()
);

create table public.events (
  id                    uuid primary key default gen_random_uuid(),
  event_name            text not null check (char_length(btrim(event_name)) between 1 and 200),
  description           text check (description is null or char_length(description) <= 2000),
  event_date            date,
  access_code_hash      text,
  access_code_required  boolean generated always as (access_code_hash is not null) stored,
  status                text not null default 'draft'
                          check (status in ('draft', 'live', 'closed', 'archived')),
  created_by            uuid references auth.users (id) on delete set null,
  created_at            timestamptz not null default now()
);
create index events_status_idx on public.events (status, event_date desc);

create table public.questions (
  id                      uuid primary key default gen_random_uuid(),
  event_id                uuid not null references public.events (id) on delete cascade,
  question_text           text not null check (char_length(btrim(question_text)) between 1 and 500),
  description             text check (description is null or char_length(description) <= 1000),
  question_type           text not null default 'single' check (question_type in ('single', 'multiple')),
  max_selections          int  not null default 1 check (max_selections >= 1),
  position                int  not null default 0,
  status                  text not null default 'ready' check (status in ('draft', 'ready', 'archived')),
  is_active               boolean not null default false,
  voting_open             boolean not null default false,
  results_visible         boolean not null default false,
  voting_duration_seconds int check (voting_duration_seconds is null or voting_duration_seconds between 5 and 86400),
  voting_ends_at          timestamptz,
  created_at              timestamptz not null default now(),
  constraint questions_single_max check (question_type <> 'single' or max_selections = 1),
  constraint questions_id_event_uk unique (id, event_id)
);
create index questions_event_idx on public.questions (event_id, position, created_at);
-- At most one active question per event.
create unique index questions_one_active_per_event on public.questions (event_id) where is_active;

create table public.answer_options (
  id             uuid primary key default gen_random_uuid(),
  question_id    uuid not null references public.questions (id) on delete cascade,
  option_text    text not null check (char_length(btrim(option_text)) between 1 and 300),
  display_order  int  not null default 0,
  constraint answer_options_id_question_uk unique (id, question_id)
);
create index answer_options_question_idx on public.answer_options (question_id, display_order);

create table public.participants (
  id                      uuid primary key default gen_random_uuid(),
  event_id                uuid not null references public.events (id) on delete cascade,
  participant_token_hash  text not null check (char_length(participant_token_hash) = 64),
  created_at              timestamptz not null default now(),
  constraint participants_event_token_uk unique (event_id, participant_token_hash),
  constraint participants_id_event_uk unique (id, event_id)
);

create table public.votes (
  id              uuid primary key default gen_random_uuid(),
  event_id        uuid not null,
  question_id     uuid not null,
  option_id       uuid not null,
  participant_id  uuid not null,
  -- Maintained by trigger from questions.question_type; powers the partial
  -- unique index below that makes single-choice "one vote per question" a
  -- hard database guarantee.
  is_single       boolean not null default false,
  created_at      timestamptz not null default now(),
  -- Composite FKs guarantee the option belongs to the question and the
  -- question/participant belong to the same event.
  constraint votes_question_fk    foreign key (question_id, event_id)       references public.questions (id, event_id)          on delete cascade,
  constraint votes_option_fk      foreign key (option_id, question_id)      references public.answer_options (id, question_id)  on delete cascade,
  constraint votes_participant_fk foreign key (participant_id, event_id)    references public.participants (id, event_id)       on delete cascade,
  -- Multiple-choice: an option can only be picked once per participant.
  constraint votes_unique_selection unique (participant_id, question_id, option_id)
);
-- Single-choice: exactly one row per participant per question.
create unique index votes_single_choice_uk on public.votes (participant_id, question_id) where is_single;
create index votes_question_option_idx on public.votes (question_id, option_id);
create index votes_event_idx on public.votes (event_id);

-- -----------------------------------------------------------------------------
-- Helper functions
-- -----------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'admin');
$$;

create or replace function public.hash_token(p_token text)
returns text
language sql immutable
set search_path = public, extensions
as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

-- Create a profile row for every new auth user (role defaults to 'viewer';
-- promote the first admin manually, see README).
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Defence-in-depth: validate every inserted vote regardless of how it got there.
create or replace function public.votes_before_insert()
returns trigger
language plpgsql
as $$
declare
  q   public.questions;
  cnt int;
begin
  select * into q from public.questions where id = new.question_id;
  if not found then
    raise exception 'question_not_found';
  end if;
  new.is_single := (q.question_type = 'single');

  perform pg_advisory_xact_lock(hashtextextended(new.participant_id::text || ':' || new.question_id::text, 0));

  select count(*) into cnt
    from public.votes
   where participant_id = new.participant_id and question_id = new.question_id;
  if cnt + 1 > q.max_selections then
    raise exception 'max_selections_exceeded';
  end if;
  return new;
end;
$$;

create trigger votes_before_insert
  before insert on public.votes
  for each row execute function public.votes_before_insert();

-- -----------------------------------------------------------------------------
-- Row Level Security (admins only; audience uses RPCs below)
-- -----------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.events         enable row level security;
alter table public.questions      enable row level security;
alter table public.answer_options enable row level security;
alter table public.participants   enable row level security;
alter table public.votes          enable row level security;

create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy profiles_admin_update on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy events_admin_all on public.events
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy questions_admin_all on public.questions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy answer_options_admin_all on public.answer_options
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy participants_admin_select on public.participants
  for select to authenticated using (public.is_admin());
create policy votes_admin_select on public.votes
  for select to authenticated using (public.is_admin());
create policy votes_admin_delete on public.votes
  for delete to authenticated using (public.is_admin());

-- Explicit grants (RLS policies above still decide which rows are visible).
-- Scoped to LivePulse's own tables so the migration is safe in a project that
-- already contains other tables in the public schema.
revoke all on public.profiles, public.events, public.questions, public.answer_options,
              public.participants, public.votes from anon, authenticated;
grant select, insert, update, delete on public.events, public.questions, public.answer_options to authenticated;
grant select on public.participants, public.profiles to authenticated;
grant select, delete on public.votes to authenticated;
grant update (role, full_name) on public.profiles to authenticated;

-- -----------------------------------------------------------------------------
-- Internal: results aggregation (percentages come from real vote rows)
-- -----------------------------------------------------------------------------

create or replace function public._results_json(p_question_id uuid)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  with c as (
    select o.id, o.option_text, o.display_order, count(v.id)::int as votes
      from public.answer_options o
      left join public.votes v on v.option_id = o.id
     where o.question_id = p_question_id
     group by o.id
  ),
  r as (
    select count(distinct participant_id)::int as n from public.votes where question_id = p_question_id
  )
  select jsonb_build_object(
    'question_id', p_question_id,
    'respondents', (select n from r),
    'total_selections', (select coalesce(sum(votes), 0)::int from c),
    'participants', (select count(*)::int from public.participants p
                      where p.event_id = (select event_id from public.questions where id = p_question_id)),
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
               'option_id', c.id,
               'option_text', c.option_text,
               'votes', c.votes,
               'percent', case when (select n from r) = 0 then 0
                               else round(c.votes * 100.0 / (select n from r), 1) end
             ) order by c.display_order)
        from c), '[]'::jsonb)
  );
$$;

-- -----------------------------------------------------------------------------
-- Audience RPCs (callable by anon)
-- -----------------------------------------------------------------------------

create or replace function public.get_public_event(p_event_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare e public.events;
begin
  select * into e from public.events where id = p_event_id;
  if not found then
    raise exception 'event_not_found';
  end if;
  return jsonb_build_object(
    'id', e.id, 'event_name', e.event_name, 'description', e.description,
    'status', e.status, 'access_code_required', e.access_code_required);
end;
$$;

-- Registers the browser's anonymous token as a participant. When the event has
-- an access code, it must be supplied the first time.
create or replace function public.join_event(p_event_id uuid, p_token text, p_access_code text default null)
returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  e   public.events;
  h   text;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 256 then
    raise exception 'invalid_token';
  end if;
  select * into e from public.events where id = p_event_id;
  if not found then
    raise exception 'event_not_found';
  end if;
  h := public.hash_token(p_token);

  if exists (select 1 from public.participants where event_id = p_event_id and participant_token_hash = h) then
    return;
  end if;

  if e.status <> 'live' then
    raise exception 'event_not_live';
  end if;
  if e.access_code_hash is not null
     and (p_access_code is null or extensions.crypt(btrim(p_access_code), e.access_code_hash) <> e.access_code_hash) then
    raise exception 'invalid_access_code';
  end if;

  insert into public.participants (event_id, participant_token_hash)
  values (p_event_id, h)
  on conflict do nothing;
end;
$$;

-- Everything the voting screen needs in one call. Results are only included
-- when the administrator has enabled result visibility for the question.
create or replace function public.get_audience_state(p_event_id uuid, p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  e     public.events;
  pid   uuid;
  q     public.questions;
  num   int;
  is_open boolean;
  opts  jsonb;
  mine  jsonb;
  res   jsonb;
  qjson jsonb := null;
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
        'results_visible', q.results_visible, 'results', res);
    end if;
  end if;

  return jsonb_build_object(
    'event', jsonb_build_object('id', e.id, 'event_name', e.event_name, 'description', e.description, 'status', e.status),
    'server_time', now(),
    'question', qjson);
end;
$$;

-- Atomic, validated vote submission.
create or replace function public.submit_vote(p_event_id uuid, p_question_id uuid, p_token text, p_option_ids uuid[])
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  e     public.events;
  q     public.questions;
  pid   uuid;
  opts  uuid[];
  n     int;
  valid int;
begin
  select * into e from public.events where id = p_event_id;
  if not found or e.status <> 'live' then
    raise exception 'event_not_live';
  end if;

  select id into pid from public.participants
   where event_id = p_event_id and participant_token_hash = public.hash_token(p_token);
  if pid is null then
    raise exception 'not_joined';
  end if;

  select * into q from public.questions where id = p_question_id and event_id = p_event_id;
  if not found then
    raise exception 'question_not_found';
  end if;
  if not q.is_active or q.status = 'archived' then
    raise exception 'question_not_active';
  end if;
  if not q.voting_open or (q.voting_ends_at is not null and q.voting_ends_at <= now()) then
    raise exception 'voting_closed';
  end if;

  select array_agg(distinct x) into opts from unnest(p_option_ids) as x;
  n := coalesce(cardinality(opts), 0);
  if n < 1 or n > q.max_selections then
    raise exception 'invalid_selection';
  end if;
  select count(*)::int into valid from public.answer_options where question_id = q.id and id = any (opts);
  if valid <> n then
    raise exception 'invalid_option';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(pid::text || ':' || q.id::text, 0));
  if exists (select 1 from public.votes where participant_id = pid and question_id = q.id) then
    raise exception 'already_voted';
  end if;

  begin
    insert into public.votes (event_id, question_id, option_id, participant_id)
    select p_event_id, q.id, o, pid from unnest(opts) as o;
  exception when unique_violation then
    raise exception 'already_voted';
  end;
end;
$$;

-- Results: admins always; everyone else only once visibility is enabled.
create or replace function public.get_question_results(p_question_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare q public.questions;
begin
  select * into q from public.questions where id = p_question_id;
  if not found then
    raise exception 'question_not_found';
  end if;
  if not (public.is_admin() or q.results_visible) then
    raise exception 'results_hidden';
  end if;
  return public._results_json(p_question_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Admin RPCs (authenticated + is_admin())
-- -----------------------------------------------------------------------------

create or replace function public.admin_save_event(
  p_id uuid, p_name text, p_description text, p_date date, p_status text,
  p_access_code text default null, p_clear_access_code boolean default false)
returns uuid
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  eid uuid := p_id;
  code text := nullif(btrim(coalesce(p_access_code, '')), '');
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if code is not null and char_length(code) < 4 then raise exception 'access_code_too_short'; end if;

  if eid is null then
    insert into public.events (event_name, description, event_date, status, access_code_hash, created_by)
    values (btrim(p_name), p_description, p_date, p_status,
            case when code is null then null else extensions.crypt(code, extensions.gen_salt('bf')) end,
            auth.uid())
    returning id into eid;
  else
    update public.events set
      event_name = btrim(p_name),
      description = p_description,
      event_date = p_date,
      status = p_status,
      access_code_hash = case
        when p_clear_access_code then null
        when code is not null then extensions.crypt(code, extensions.gen_salt('bf'))
        else access_code_hash end
    where id = eid;
    if not found then raise exception 'event_not_found'; end if;
  end if;
  return eid;
end;
$$;

-- p_options: [{"id": "<uuid or null>", "text": "..."}] in display order.
-- Options omitted from the array are deleted (their votes go with them).
create or replace function public.admin_save_question(
  p_id uuid, p_event_id uuid, p_text text, p_description text, p_type text,
  p_max int, p_duration int, p_status text, p_options jsonb)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  qid uuid := p_id;
  old public.questions;
  opt jsonb;
  idx int := 0;
  keep uuid[] := '{}';
  oid uuid;
  total int := jsonb_array_length(p_options);
  eff_max int;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if total < 2 then raise exception 'need_at_least_two_options'; end if;
  eff_max := case when p_type = 'single' then 1 else p_max end;
  if p_type = 'multiple' and (eff_max < 2 or eff_max > total) then
    raise exception 'invalid_max_selections';
  end if;

  if qid is null then
    insert into public.questions (event_id, question_text, description, question_type, max_selections,
                                  voting_duration_seconds, status, position)
    values (p_event_id, btrim(p_text), p_description, p_type, eff_max, p_duration, p_status,
            coalesce((select max(position) + 1 from public.questions where event_id = p_event_id), 0))
    returning id into qid;
  else
    select * into old from public.questions where id = qid;
    if not found then raise exception 'question_not_found'; end if;
    if (old.question_type <> p_type or old.max_selections <> eff_max)
       and exists (select 1 from public.votes where question_id = qid) then
      raise exception 'question_has_votes';
    end if;
    update public.questions set
      question_text = btrim(p_text), description = p_description, question_type = p_type,
      max_selections = eff_max, voting_duration_seconds = p_duration, status = p_status,
      is_active = case when p_status = 'archived' then false else is_active end,
      voting_open = case when p_status = 'archived' then false else voting_open end
    where id = qid;
  end if;

  for opt in select * from jsonb_array_elements(p_options) loop
    oid := nullif(opt ->> 'id', '')::uuid;
    if oid is not null and exists (select 1 from public.answer_options where id = oid and question_id = qid) then
      update public.answer_options set option_text = btrim(opt ->> 'text'), display_order = idx where id = oid;
    else
      insert into public.answer_options (question_id, option_text, display_order)
      values (qid, btrim(opt ->> 'text'), idx) returning id into oid;
    end if;
    keep := keep || oid;
    idx := idx + 1;
  end loop;

  delete from public.answer_options where question_id = qid and not (id = any (keep));
  return qid;
end;
$$;

create or replace function public.admin_set_active(p_question_id uuid, p_active boolean)
returns void
language plpgsql security definer
set search_path = public
as $$
declare q public.questions;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into q from public.questions where id = p_question_id;
  if not found then raise exception 'question_not_found'; end if;

  if p_active then
    if q.status = 'archived' then raise exception 'question_archived'; end if;
    update public.questions set is_active = false, voting_open = false
     where event_id = q.event_id and is_active and id <> q.id;
    update public.questions set is_active = true where id = q.id;
  else
    update public.questions set is_active = false, voting_open = false, voting_ends_at = null where id = q.id;
  end if;
end;
$$;

create or replace function public.admin_set_voting(p_question_id uuid, p_open boolean)
returns void
language plpgsql security definer
set search_path = public
as $$
declare q public.questions;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into q from public.questions where id = p_question_id;
  if not found then raise exception 'question_not_found'; end if;

  if p_open then
    if q.status = 'archived' then raise exception 'question_archived'; end if;
    update public.questions set is_active = false, voting_open = false
     where event_id = q.event_id and is_active and id <> q.id;
    update public.questions set
      is_active = true,
      voting_open = true,
      voting_ends_at = case when q.voting_duration_seconds is null then null
                            else now() + make_interval(secs => q.voting_duration_seconds) end
    where id = q.id;
  else
    update public.questions set voting_open = false, voting_ends_at = null where id = q.id;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants for functions
-- -----------------------------------------------------------------------------

-- Functions are executable by PUBLIC by default; lock LivePulse's down, then grant explicitly.
revoke all on function
  public.is_admin(), public.hash_token(text), public.handle_new_user(), public.votes_before_insert(),
  public._results_json(uuid), public.get_public_event(uuid), public.join_event(uuid, text, text),
  public.get_audience_state(uuid, text), public.submit_vote(uuid, uuid, text, uuid[]),
  public.get_question_results(uuid),
  public.admin_save_event(uuid, text, text, date, text, text, boolean),
  public.admin_save_question(uuid, uuid, text, text, text, int, int, text, jsonb),
  public.admin_set_active(uuid, boolean), public.admin_set_voting(uuid, boolean)
  from public, anon, authenticated;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.get_public_event(uuid) to anon, authenticated;
grant execute on function public.join_event(uuid, text, text) to anon, authenticated;
grant execute on function public.get_audience_state(uuid, text) to anon, authenticated;
grant execute on function public.submit_vote(uuid, uuid, text, uuid[]) to anon, authenticated;
grant execute on function public.get_question_results(uuid) to anon, authenticated;
grant execute on function public.admin_save_event(uuid, text, text, date, text, text, boolean) to authenticated;
grant execute on function public.admin_save_question(uuid, uuid, text, text, text, int, int, text, jsonb) to authenticated;
grant execute on function public.admin_set_active(uuid, boolean) to authenticated;
grant execute on function public.admin_set_voting(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Realtime (admin dashboards subscribe; RLS applies to realtime too)
-- -----------------------------------------------------------------------------

alter table public.votes replica identity full;
alter table public.questions replica identity full;

do $$
begin
  begin alter publication supabase_realtime add table public.votes;     exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.questions; exception when duplicate_object then null; end;
end $$;
