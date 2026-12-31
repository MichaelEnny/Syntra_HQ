-- The conversations list (§6.7): one page of a project's conversations, newest
-- first, each with its first visitor message (a preview) and its message count.
-- PostgREST aggregates stay off project-wide (§9), so the count lives here.

-- ---------------------------------------------------------------------------
-- list_conversations
--
-- SECURITY INVOKER: called with the owner's token, RLS on conversations and
-- messages applies, so another owner's project returns no rows. service_role
-- bypasses RLS: the server calls it that way only after checking ownership.
--
-- Keyset paging on (created_at desc, id desc), the order of
-- conversations_project_id_created_at_id_idx: a page holds the rows strictly
-- before (p_before_created_at, p_before_id), so equal created_at values never
-- give gaps or repeats. Give both cursor values or neither.
--
-- p_limit has a default only because it follows parameters that do; the default
-- is CONVERSATIONS_PAGE_SIZE (50) in packages/shared. Callers pass it.
--
-- first_message_preview: the first visitor message, at most 140 characters
-- (139 and an ellipsis when cut). '' when a conversation has no visitor message.
-- ---------------------------------------------------------------------------

create function public.list_conversations(
  p_project_id uuid,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 50
)
returns table (
  id uuid,
  project_id uuid,
  visitor_id uuid,
  created_at timestamptz,
  first_message_preview text,
  message_count integer
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_project_id is null then
    raise exception 'p_project_id is required';
  end if;
  if (p_before_created_at is null) <> (p_before_id is null) then
    raise exception 'give both p_before_created_at and p_before_id, or neither';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'p_limit must be 1 to 100';
  end if;

  return query
  with page as (
    select c.id, c.project_id, c.visitor_id, c.created_at
    from public.conversations c
    where c.project_id = p_project_id
      and (
        p_before_created_at is null
        or (c.created_at, c.id) < (p_before_created_at, p_before_id)
      )
    order by c.created_at desc, c.id desc
    limit p_limit
  )
  select
    page.id,
    page.project_id,
    page.visitor_id,
    page.created_at,
    coalesce(
      (
        select case
          when char_length(m.body) > 140 then left(m.body, 139) || '…'
          else m.body
        end
        from public.messages m
        where m.conversation_id = page.id and m.role = 'visitor'
        order by m.created_at, m.id
        limit 1
      ),
      ''
    ),
    (
      select count(*)::integer
      from public.messages m
      where m.conversation_id = page.id
    )
  from page
  order by page.created_at desc, page.id desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: the owner (authenticated, under RLS) and the server (service_role)
-- ---------------------------------------------------------------------------

revoke all on function public.list_conversations(uuid, timestamptz, uuid, integer)
from public, anon, authenticated, service_role;

grant execute on function public.list_conversations(uuid, timestamptz, uuid, integer)
to authenticated, service_role;
