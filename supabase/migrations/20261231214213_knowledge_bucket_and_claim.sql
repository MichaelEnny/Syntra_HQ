-- The database side of file uploads (§6.4): the private `knowledge` bucket and the
-- one-time claim `finalize` uses.

-- ---------------------------------------------------------------------------
-- knowledge bucket
--
-- Private: files are reached only through the server (service_role) and the
-- one-time signed upload URLs it makes. There are deliberately no storage.objects
-- policies: RLS is on for storage.objects, so anon and authenticated get nothing.
--
-- file_size_limit = MAX_KNOWLEDGE_FILE_BYTES (10 MB) in packages/shared.
-- allowed_mime_types: PDF, plain text, and both Markdown types in use
-- (text/markdown, the registered one, and text/x-markdown, the older one some
-- browsers and OSes still report). The upload code should send the Content-Type
-- from the extension, since browsers often report "" for .md files.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'knowledge',
  'knowledge',
  false,
  10485760,
  array['application/pdf', 'text/plain', 'text/markdown', 'text/x-markdown']
);

-- ---------------------------------------------------------------------------
-- claim_knowledge_source
--
-- Moves a file source from 'uploading' to 'processing' in one UPDATE, only if it
-- belongs to p_project_id and was reserved less than 2 hours ago (the same cut-off
-- reserve_knowledge_source uses to reclaim). So finalize runs at most once per
-- source: of two calls at the same moment, the second waits for the first's row
-- lock, re-checks `status = 'uploading'`, matches nothing and gets 'not_found'.
--
-- Returns:
--   'ok'         claimed; type and storage_key say which file to process
--   'expired'    still 'uploading' but 2 hours or older; nothing changed
--   'not_found'  missing, another project's, already claimed, or not a file
-- ---------------------------------------------------------------------------

create function public.claim_knowledge_source(
  p_project_id uuid,
  p_source_id uuid
)
returns table (status text, type text, storage_key text)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_type text;
  v_storage_key text;
begin
  update public.knowledge_sources s
  set status = 'processing'
  where s.id = p_source_id
    and s.project_id = p_project_id
    and s.status = 'uploading'
    and s.created_at >= now() - interval '2 hours'
  returning s.type, s.storage_key into v_type, v_storage_key;

  if found then
    return query select 'ok'::text, v_type, v_storage_key;
    return;
  end if;

  -- Nothing claimed: tell an expired reservation apart from everything else.
  perform 1
  from public.knowledge_sources s
  where s.id = p_source_id
    and s.project_id = p_project_id
    and s.status = 'uploading';
  if found then
    return query select 'expired'::text, null::text, null::text;
  else
    return query select 'not_found'::text, null::text, null::text;
  end if;
end;
$$;

revoke all on function public.claim_knowledge_source(uuid, uuid)
from public, anon, authenticated, service_role;

grant execute on function public.claim_knowledge_source(uuid, uuid) to service_role;
