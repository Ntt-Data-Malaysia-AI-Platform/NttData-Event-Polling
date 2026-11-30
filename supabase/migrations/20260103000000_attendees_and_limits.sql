-- =============================================================================
-- LivePulse – attendee details and question limit
--   * Attendees give a name and email (phone optional) before voting. Per-event
--     switch events.collect_details (default true) turns this off.
--   * An email can only be registered once per event. Joining again with the same
--     email (new phone, cleared browser storage) re-attaches the new browser to
--     the existing participant, so one person still has one set of votes.
--   * At most 10 questions per event.
-- Safe to run after 20260101000000_livepulse_init.sql and 20260102000000_run_flow.sql
-- =============================================================================

-- ---------------------------------------------------------------- attendees
alter table public.participants
  add column full_name text,
  add column email     text,
  add column phone     text,
  add constraint participants_name_len check (full_name is null or char_length(btrim(full_name)) between 2 and 100),
  add constraint participants_email_fmt check (email is null or (char_length(email) <= 254 and email ~ '^[^@ ]+@[^@ ]+\.[^@ ]+$')),
  add constraint participants_phone_fmt check (phone is null or phone ~ '^[-0-9+() ]{6,20}$');

create unique index participants_event_email_uk on public.participants (event_id, lower(email)) where email is not null;

alter table public.events add column collect_details boolean not null default true;

-- ------------------------------------------------------------ public event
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
    'status', e.status, 'access_code_required', e.access_code_required,
    'collect_details', e.collect_details);
end;
$$;

-- --------------------------------------------------------------- join event
drop function if exists public.join_event(uuid, text, text);

create or replace function public.join_event(
  p_event_id uuid, p_token text, p_access_code text default null,
  p_name text default null, p_email text default null, p_phone text default null)
returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  e        public.events;
  h        text;
  nm       text := nullif(btrim(coalesce(p_name, '')), '');
  em       text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  ph       text := nullif(btrim(coalesce(p_phone, '')), '');
  existing uuid;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 256 then
    raise exception 'invalid_token';
  end if;
  select * into e from public.events where id = p_event_id;
  if not found then
    raise exception 'event_not_found';
  end if;
  h := public.hash_token(p_token);

  -- Returning browser: nothing more to check.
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

  if e.collect_details then
    if nm is null and em is null then
      raise exception 'details_required';
    end if;
    if nm is null or char_length(nm) < 2 or char_length(nm) > 100 then
      raise exception 'invalid_name';
    end if;
    if em is null or char_length(em) > 254 or em !~ '^[^@ ]+@[^@ ]+\.[^@ ]+$' then
      raise exception 'invalid_email';
    end if;
    if ph is not null and ph !~ '^[-0-9+() ]{6,20}$' then
      raise exception 'invalid_phone';
    end if;

    -- Same email again: re-attach this browser to the existing participant.
    select id into existing from public.participants where event_id = p_event_id and lower(email) = em;
    if found then
      update public.participants
         set participant_token_hash = h, full_name = nm, phone = coalesce(ph, phone)
       where id = existing;
      return;
    end if;

    insert into public.participants (event_id, participant_token_hash, full_name, email, phone)
    values (p_event_id, h, nm, em, ph);
  else
    insert into public.participants (event_id, participant_token_hash)
    values (p_event_id, h)
    on conflict do nothing;
  end if;
end;
$$;

-- --------------------------------------------------------------- save event
drop function if exists public.admin_save_event(uuid, text, text, date, text, text, boolean);

create or replace function public.admin_save_event(
  p_id uuid, p_name text, p_description text, p_date date, p_status text,
  p_access_code text default null, p_clear_access_code boolean default false,
  p_collect_details boolean default null)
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
    insert into public.events (event_name, description, event_date, status, access_code_hash, collect_details, created_by)
    values (btrim(p_name), p_description, p_date, p_status,
            case when code is null then null else extensions.crypt(code, extensions.gen_salt('bf')) end,
            coalesce(p_collect_details, true),
            auth.uid())
    returning id into eid;
  else
    update public.events set
      event_name = btrim(p_name),
      description = p_description,
      event_date = p_date,
      status = p_status,
      collect_details = coalesce(p_collect_details, collect_details),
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

-- ------------------------------------------------------- 10-question limit
create or replace function public.questions_limit()
returns trigger
language plpgsql
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.event_id::text, 10));
  if (select count(*) from public.questions where event_id = new.event_id) >= 10 then
    raise exception 'max_questions_reached';
  end if;
  return new;
end;
$$;

create trigger questions_limit
  before insert on public.questions
  for each row execute function public.questions_limit();

-- ------------------------------------------------------------------- grants
revoke all on function
  public.join_event(uuid, text, text, text, text, text),
  public.admin_save_event(uuid, text, text, date, text, text, boolean, boolean),
  public.questions_limit()
  from public, anon, authenticated;

grant execute on function public.join_event(uuid, text, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_save_event(uuid, text, text, date, text, text, boolean, boolean) to authenticated;
