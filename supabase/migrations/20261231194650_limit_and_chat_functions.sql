-- The functions that enforce plan limits and save chat turns.
--
-- Plan limits come in as arguments (from PLAN_LIMITS in packages/shared); no plan
-- number lives here. Only service_role may call these, always after the route has
-- checked who is asking.
--
-- Every function returns a `status` a route can map without reading error text:
--   'ok'             done
--   'limit_reached'  refused by a plan limit, nothing written     (402 / 429)
--   'not_found'      the account, project or conversation is missing,
--                    or belongs to another project                (404)
--
-- Concurrency: the three that count (create_project, reserve_knowledge_source,
-- consume_message) check and write under a row lock, so two calls at the same
-- moment can't both pass a limit. Each says how below.

-- ---------------------------------------------------------------------------
-- create_project
--
-- Locks the owner's account row, so one owner's create_project calls run one at
-- a time. The count runs after the lock is held, as a new statement, so it sees
-- every project a call before it committed.
-- ---------------------------------------------------------------------------

create function public.create_project(
  p_owner_id text,
  p_name text,
  p_project_limit integer
)
returns table (status text, project_id uuid, public_key text)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_count integer;
  v_project_id uuid;
  v_public_key text;
begin
  if p_project_limit is null or p_project_limit < 0 then
    raise exception 'p_project_limit must be 0 or more';
  end if;

  perform 1 from public.accounts a where a.clerk_user_id = p_owner_id for update;
  if not found then
    return query select 'not_found'::text, null::uuid, null::text;
    return;
  end if;

  select count(*) into v_count from public.projects p where p.owner_id = p_owner_id;
  if v_count >= p_project_limit then
    return query select 'limit_reached'::text, null::uuid, null::text;
    return;
  end if;

  -- 32 random bytes (two v4 UUIDs, 244 random bits), base64url without padding:
  -- 'pk_' + 43 characters, which passes publicKeySchema.
  v_public_key := 'pk_' || rtrim(
    translate(
      encode(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()), 'base64'),
      '+/', '-_'
    ),
    '='
  );

  insert into public.projects (owner_id, name, public_key)
  values (p_owner_id, p_name, v_public_key)
  returning id into v_project_id;

  insert into public.widget_configs (project_id) values (v_project_id);

  return query select 'ok'::text, v_project_id, v_public_key;
end;
$$;

-- ---------------------------------------------------------------------------
-- reserve_knowledge_source
--
-- Pasted text starts as 'processing'; a file starts as 'uploading' until
-- finalize claims it. Every status counts toward the limit, except 'uploading'
-- reservations older than 2 hours: those are reclaimed (§6.4). Their rows stay;
-- finalize must refuse them, and removing them with their files is left to the
-- code that owns Storage.
--
-- Locks the project row, so one project's reservations run one at a time and
-- each count sees the rows the call before it committed.
-- ---------------------------------------------------------------------------

create function public.reserve_knowledge_source(
  p_project_id uuid,
  p_title text,
  p_type text,
  p_storage_key text,
  p_source_limit integer
)
returns table (status text, source_id uuid)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_count integer;
  v_source_id uuid;
begin
  if p_source_limit is null or p_source_limit < 0 then
    raise exception 'p_source_limit must be 0 or more';
  end if;

  perform 1 from public.projects p where p.id = p_project_id for update;
  if not found then
    return query select 'not_found'::text, null::uuid;
    return;
  end if;

  select count(*) into v_count
  from public.knowledge_sources s
  where s.project_id = p_project_id
    and not (s.status = 'uploading' and s.created_at < now() - interval '2 hours');
  if v_count >= p_source_limit then
    return query select 'limit_reached'::text, null::uuid;
    return;
  end if;

  insert into public.knowledge_sources (project_id, title, type, storage_key, status)
  values (
    p_project_id,
    p_title,
    p_type,
    p_storage_key,
    case when p_type = 'text' then 'processing' else 'uploading' end
  )
  returning id into v_source_id;

  return query select 'ok'::text, v_source_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- consume_message
--
-- Counts one message in a single UPDATE. If the project's period started before
-- this calendar month (UTC), the count starts again from 0 first. At the limit
-- nothing changes.
--
-- The UPDATE locks the row. A second call waiting on that lock re-checks the
-- WHERE clause against the row the first call committed, so both can't pass.
-- ---------------------------------------------------------------------------

create function public.consume_message(
  p_project_id uuid,
  p_message_limit integer
)
returns table (status text, messages_used integer, period_start timestamptz)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_month timestamptz := date_trunc('month', now(), 'UTC');
  v_used integer;
  v_period timestamptz;
begin
  if p_message_limit is null or p_message_limit < 0 then
    raise exception 'p_message_limit must be 0 or more';
  end if;

  update public.projects p
  set messages_used = case when p.period_start < v_month then 1 else p.messages_used + 1 end,
      period_start = greatest(p.period_start, v_month)
  where p.id = p_project_id
    and (case when p.period_start < v_month then 0 else p.messages_used end) < p_message_limit
  returning p.messages_used, p.period_start into v_used, v_period;

  if found then
    return query select 'ok'::text, v_used, v_period;
    return;
  end if;

  select p.messages_used, p.period_start into v_used, v_period
  from public.projects p where p.id = p_project_id;
  if not found then
    return query select 'not_found'::text, null::integer, null::timestamptz;
  else
    return query select 'limit_reached'::text, v_used, v_period;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- save_chat_turn
--
-- Saves the visitor's message and the bot's reply. With no conversation id it
-- starts a conversation. A conversation id from another project is 'not_found'.
-- Counts nothing, so it needs no lock.
-- ---------------------------------------------------------------------------

create function public.save_chat_turn(
  p_project_id uuid,
  p_visitor_id uuid,
  p_visitor_message text,
  p_bot_reply text,
  p_conversation_id uuid default null
)
returns table (status text, conversation_id uuid)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_conversation_id uuid;
begin
  if p_conversation_id is null then
    perform 1 from public.projects p where p.id = p_project_id;
    if not found then
      return query select 'not_found'::text, null::uuid;
      return;
    end if;

    insert into public.conversations (project_id, visitor_id)
    values (p_project_id, p_visitor_id)
    returning id into v_conversation_id;
  else
    select c.id into v_conversation_id
    from public.conversations c
    where c.id = p_conversation_id and c.project_id = p_project_id;
    if not found then
      return query select 'not_found'::text, null::uuid;
      return;
    end if;
  end if;

  -- Two statements, so clock_timestamp() puts the reply after the question.
  insert into public.messages (conversation_id, role, body)
  values (v_conversation_id, 'visitor', p_visitor_message);
  insert into public.messages (conversation_id, role, body)
  values (v_conversation_id, 'bot', p_bot_reply);

  return query select 'ok'::text, v_conversation_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- match_chunks
--
-- The 5 chunks closest to the question (cosine distance) from 'ready' sources in
-- one project. An unknown project returns no rows.
--
-- Exact search, on purpose. The HNSW index holds every project's chunks, and
-- Postgres filters by project after the index scan, which only looks at about
-- ef_search (40) neighbours. If other projects hold many similar chunks, this
-- project could get fewer than 5 rows, or none. The MATERIALIZED CTE gathers this
-- project's ready chunks first (by the project_id index), so the sort can't use
-- the HNSW index and always sees all of them. A project has at most 25 sources,
-- so that set stays small.
-- ---------------------------------------------------------------------------

create function public.match_chunks(
  p_project_id uuid,
  p_query_embedding extensions.vector(1536)
)
returns table (id uuid, source_id uuid, content text, distance double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  with candidates as materialized (
    select
      c.id,
      c.source_id,
      c.content,
      c.embedding operator(extensions.<=>) p_query_embedding as distance
    from public.knowledge_chunks c
    join public.knowledge_sources s
      on s.id = c.source_id and s.project_id = c.project_id
    where c.project_id = p_project_id
      and s.status = 'ready'
  )
  select candidates.id, candidates.source_id, candidates.content, candidates.distance
  from candidates
  order by candidates.distance, candidates.id
  limit 5;
$$;

-- ---------------------------------------------------------------------------
-- Grants: service_role only
-- ---------------------------------------------------------------------------

revoke all on function
  public.create_project(text, text, integer),
  public.reserve_knowledge_source(uuid, text, text, text, integer),
  public.consume_message(uuid, integer),
  public.save_chat_turn(uuid, uuid, text, text, uuid),
  public.match_chunks(uuid, extensions.vector)
from public, anon, authenticated, service_role;

grant execute on function
  public.create_project(text, text, integer),
  public.reserve_knowledge_source(uuid, text, text, text, integer),
  public.consume_message(uuid, integer),
  public.save_chat_turn(uuid, uuid, text, text, uuid),
  public.match_chunks(uuid, extensions.vector)
to service_role;
