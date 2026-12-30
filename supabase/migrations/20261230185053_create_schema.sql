-- All tables, plus the access rules that keep one owner's data away from another.
-- The Data API is public, so the grants and policies below are the boundary.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.accounts (
  clerk_user_id text primary key,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  created_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.accounts (clerk_user_id) on delete cascade,
  -- Owners can rename through the Data API, which skips the API's validation.
  name text not null check (char_length(name) <= 100 and name ~ '\S'),
  public_key text not null unique,
  messages_used integer not null default 0 check (messages_used >= 0),
  -- Usage resets each calendar month (UTC).
  period_start timestamptz not null default date_trunc('month', now(), 'UTC'),
  created_at timestamptz not null default now()
);

-- The defaults must match DEFAULT_WIDGET_CONFIG in packages/shared.
create table public.widget_configs (
  project_id uuid primary key references public.projects (id) on delete cascade,
  button_color text not null default '#000000',
  position text not null default 'bottom-right'
    check (position in ('bottom-right', 'bottom-left', 'top-right', 'top-left')),
  label text not null default 'Chat with us',
  animation text not null default 'fade' check (animation in ('fade', 'slide', 'scale')),
  header_text text not null default 'Chat with us',
  show_badge boolean not null default false
);

create table public.knowledge_sources (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null,
  type text not null check (type in ('text', 'pdf', 'md', 'txt')),
  storage_key text,
  status text not null check (status in ('uploading', 'processing', 'ready', 'failed')),
  created_at timestamptz not null default now(),
  -- Pasted text has no file.
  check (type <> 'text' or storage_key is null),
  -- Lets a chunk reference its source and project together.
  unique (id, project_id)
);

create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  source_id uuid not null,
  content text not null,
  embedding extensions.vector(1536) not null,
  -- A chunk always belongs to the same project as its source.
  foreign key (source_id, project_id)
    references public.knowledge_sources (id, project_id) on delete cascade
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  visitor_id uuid not null,
  created_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('visitor', 'bot')),
  body text not null,
  -- Not now(): a question and its reply are saved in one transaction, and now()
  -- would give both the same time.
  created_at timestamptz not null default clock_timestamp()
);

-- ---------------------------------------------------------------------------
-- Indexes: foreign keys and list orders
-- ---------------------------------------------------------------------------

create index projects_owner_id_created_at_idx
  on public.projects (owner_id, created_at);
create index knowledge_sources_project_id_created_at_idx
  on public.knowledge_sources (project_id, created_at desc);
create index knowledge_chunks_project_id_idx
  on public.knowledge_chunks (project_id);
create index knowledge_chunks_source_id_project_id_idx
  on public.knowledge_chunks (source_id, project_id);
create index conversations_project_id_created_at_id_idx
  on public.conversations (project_id, created_at desc, id desc);
create index messages_conversation_id_created_at_idx
  on public.messages (conversation_id, created_at);

-- Cosine distance: queries must use the <=> operator to hit this index.
create index knowledge_chunks_embedding_idx
  on public.knowledge_chunks using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- RLS helpers
--
-- SECURITY DEFINER, so a policy can look up another table without running that
-- table's own policies. They live outside the schemas the Data API exposes.
-- ---------------------------------------------------------------------------

create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.owned_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.projects
  where owner_id = (select auth.jwt() ->> 'sub');
$$;

create function private.owned_conversation_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.conversations c
  join public.projects p on p.id = c.project_id
  where p.owner_id = (select auth.jwt() ->> 'sub');
$$;

revoke all on function private.owned_project_ids(), private.owned_conversation_ids()
  from public, anon, authenticated, service_role;
grant execute on function private.owned_project_ids(), private.owned_conversation_ids()
  to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.accounts enable row level security;
alter table public.projects enable row level security;
alter table public.widget_configs enable row level security;
alter table public.knowledge_sources enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

create policy "Owners read their own account" on public.accounts
  for select to authenticated
  using (clerk_user_id = (select auth.jwt() ->> 'sub'));

create policy "Owners read their own projects" on public.projects
  for select to authenticated
  using (owner_id = (select auth.jwt() ->> 'sub'));

create policy "Owners rename their own projects" on public.projects
  for update to authenticated
  using (owner_id = (select auth.jwt() ->> 'sub'))
  with check (owner_id = (select auth.jwt() ->> 'sub'));

create policy "Owners delete their own projects" on public.projects
  for delete to authenticated
  using (owner_id = (select auth.jwt() ->> 'sub'));

create policy "Owners read their projects' widget configs" on public.widget_configs
  for select to authenticated
  using (project_id in (select private.owned_project_ids()));

create policy "Owners read their projects' sources" on public.knowledge_sources
  for select to authenticated
  using (project_id in (select private.owned_project_ids()));

create policy "Owners read their projects' chunks" on public.knowledge_chunks
  for select to authenticated
  using (project_id in (select private.owned_project_ids()));

create policy "Owners read their projects' conversations" on public.conversations
  for select to authenticated
  using (project_id in (select private.owned_project_ids()));

create policy "Owners read their projects' messages" on public.messages
  for select to authenticated
  using (conversation_id in (select private.owned_conversation_ids()));

-- ---------------------------------------------------------------------------
-- Grants
--
-- Supabase may grant everything (TRUNCATE included, which RLS doesn't stop) on
-- new tables, so take it all away first.
-- ---------------------------------------------------------------------------

revoke all on
  public.accounts,
  public.projects,
  public.widget_configs,
  public.knowledge_sources,
  public.knowledge_chunks,
  public.conversations,
  public.messages
from public, anon, authenticated, service_role;

grant select on
  public.accounts,
  public.projects,
  public.widget_configs,
  public.knowledge_sources,
  public.knowledge_chunks,
  public.conversations,
  public.messages
to authenticated;

grant update (name), delete on public.projects to authenticated;

grant select, insert, update, delete on
  public.accounts,
  public.projects,
  public.widget_configs,
  public.knowledge_sources,
  public.knowledge_chunks,
  public.conversations,
  public.messages
to service_role;
