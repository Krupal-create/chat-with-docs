-- Chat with your documents: the whole database, in one query.
-- Paste all of it into Supabase > SQL Editor and click Run.
-- Safe to run again: it never deletes data.

begin;

create schema if not exists extensions;
create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------- tables

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(title) between 1 and 300),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

-- The (id, user_id) keys below mean a row can only ever point at another row
-- owned by the same user, even if the app has a bug.
create table if not exists public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null,
  user_id uuid not null,
  version_no int not null,
  -- Only the current version is ever searched.
  is_current boolean not null default false,
  status text not null default 'uploading'
    check (status in ('uploading', 'queued', 'processing', 'ready', 'failed')),
  error text,
  attempts int not null default 0,
  filename text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  page_count int,
  -- Built by the database, so nobody can point a version at another's file.
  storage_path text generated always as
    (user_id::text || '/' || document_id::text || '/' || id::text) stored,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  unique (id, user_id),
  unique (document_id, version_no),
  foreign key (document_id, user_id)
    references public.documents (id, user_id) on delete cascade
);

create unique index if not exists one_current_version
  on public.document_versions (document_id) where is_current;

create table if not exists public.chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  version_id uuid not null,
  chunk_index int not null,
  page int not null,
  content text not null,
  embedding extensions.vector(384) not null,
  fts tsvector generated always as
    (to_tsvector('english'::regconfig, content)) stored,
  unique (version_id, chunk_index),
  foreign key (version_id, user_id)
    references public.document_versions (id, user_id) on delete cascade
);

-- No vector index on purpose: an approximate index applies the user filter
-- after searching, so it can miss a user's own results. Scanning one user's
-- chunks is exact, and fast enough at this size.
create index if not exists chunks_user on public.chunks (user_id);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'New chat',
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index if not exists conversations_user
  on public.conversations (user_id, created_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (conversation_id, user_id)
    references public.conversations (id, user_id) on delete cascade
);
create index if not exists messages_conversation
  on public.messages (conversation_id, created_at);

create table if not exists public.message_sources (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null,
  user_id uuid not null,
  version_id uuid not null,
  number int not null,
  page int not null,
  quote text not null,
  foreign key (message_id, user_id)
    references public.messages (id, user_id) on delete cascade,
  foreign key (version_id, user_id)
    references public.document_versions (id, user_id) on delete cascade
);
create index if not exists message_sources_message
  on public.message_sources (message_id);
create index if not exists message_sources_version
  on public.message_sources (version_id);

-- Files waiting to be removed from storage. Backend only.
create table if not exists public.file_deletions (
  storage_path text primary key,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------- "deleted means gone"

-- Deleting a version also deletes every answer that quoted it, and lists its
-- file for removal. Runs for a deleted document or account too.
create or replace function public.clean_up_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.messages where id in (
    select message_id from public.message_sources where version_id = old.id
  );
  insert into public.file_deletions (storage_path)
    values (old.storage_path) on conflict do nothing;
  return old;
end $$;

drop trigger if exists clean_up_version on public.document_versions;
create trigger clean_up_version before delete on public.document_versions
  for each row execute function public.clean_up_version();

-- -------------------------------------------------- backend-only functions

-- Starts an upload. With no document id, it makes a new document.
create or replace function public.begin_upload(
  p_user_id uuid, p_document_id uuid, p_title text,
  p_filename text, p_mime_type text, p_size_bytes bigint
) returns public.document_versions
language plpgsql set search_path = '' as $$
declare
  doc_id uuid := p_document_id;
  result public.document_versions;
begin
  if doc_id is null then
    insert into public.documents (user_id, title)
      values (p_user_id, p_title) returning id into doc_id;
  else
    perform 1 from public.documents
      where id = doc_id and user_id = p_user_id for update;
    if not found then raise exception 'document not found'; end if;
  end if;

  insert into public.document_versions
    (document_id, user_id, version_no, filename, mime_type, size_bytes)
  values (
    doc_id, p_user_id,
    (select coalesce(max(version_no), 0) + 1
       from public.document_versions where document_id = doc_id),
    p_filename, p_mime_type, p_size_bytes
  ) returning * into result;
  return result;
end $$;

-- The file is stored. From this moment the old version can't be searched,
-- even though the new one is still being read.
create or replace function public.finish_upload(
  p_user_id uuid, p_version_id uuid
) returns void
language plpgsql set search_path = '' as $$
declare
  doc_id uuid;
  this_no int;
begin
  select document_id, version_no into doc_id, this_no
    from public.document_versions
    where id = p_version_id and user_id = p_user_id and status = 'uploading';
  if not found then raise exception 'upload not found'; end if;
  perform 1 from public.documents where id = doc_id for update;

  -- Two uploads at once: the higher version number wins.
  if exists (
    select 1 from public.document_versions
    where document_id = doc_id and is_current and version_no > this_no
  ) then
    delete from public.document_versions where id = p_version_id;
    return;
  end if;

  delete from public.chunks where version_id in (
    select id from public.document_versions
    where document_id = doc_id and is_current
  );
  update public.document_versions set is_current = false
    where document_id = doc_id and is_current;
  update public.document_versions set is_current = true, status = 'queued'
    where id = p_version_id;
end $$;

-- Hands one waiting file to the background worker. A file whose worker crashed
-- is retried, three tries at most.
create or replace function public.claim_version()
returns setof public.document_versions
language plpgsql set search_path = '' as $$
begin
  update public.document_versions
    set status = 'failed', error = 'This file could not be read.'
    where status = 'processing' and attempts >= 3
      and claimed_at < now() - interval '10 minutes';

  return query
  update public.document_versions
    set status = 'processing', attempts = attempts + 1, claimed_at = now()
    where id = (
      select id from public.document_versions
      where is_current and attempts < 3 and (
        status = 'queued' or
        (status = 'processing' and claimed_at < now() - interval '10 minutes')
      )
      order by created_at limit 1 for update skip locked
    )
    returning *;
end $$;

-- ---------------------------------------------------------------- search

-- Combines meaning (vectors) and exact words. Runs as the signed-in user.
create or replace function public.search_chunks(
  query_text text,
  query_embedding extensions.vector(384),
  match_count int default 6
) returns table (
  chunk_id uuid, document_id uuid, version_id uuid, title text,
  page int, content text, similarity float, keyword_match boolean
)
language sql stable security invoker
set search_path = public, extensions as $$
  with words as (
    -- Match any word, not all: people ask in full sentences.
    select replace(plainto_tsquery('english', query_text)::text, '&', '|')
      ::tsquery as query
  ),
  mine as (
    select c.id, c.page, c.content, c.fts, c.version_id,
           d.id as document_id, d.title,
           c.embedding <=> query_embedding as distance
    from chunks c
    join document_versions v on v.id = c.version_id
    join documents d on d.id = v.document_id
    where c.user_id = auth.uid() and v.is_current and v.status = 'ready'
  ),
  by_meaning as (
    select m.id, row_number() over (order by m.distance) as place
    from mine m order by m.distance limit 30
  ),
  by_words as (
    select m.id,
      row_number() over (order by ts_rank_cd(m.fts, w.query) desc) as place
    from mine m, words w where m.fts @@ w.query
    order by ts_rank_cd(m.fts, w.query) desc limit 30
  )
  select m.id, m.document_id, m.version_id, m.title, m.page, m.content,
         1 - m.distance, w.id is not null
  from mine m
  left join by_meaning n on n.id = m.id
  left join by_words w on w.id = m.id
  where n.id is not null or w.id is not null
  order by coalesce(1.0 / (60 + n.place), 0)
         + coalesce(1.0 / (60 + w.place), 0) desc
  limit least(match_count, 20)
$$;

-- --------------------------------------------------------------- privacy

-- Signed-in users can only read, and only their own rows. All writes go
-- through the Express backend.
do $$
declare t text;
begin
  foreach t in array array[
    'documents', 'document_versions', 'chunks',
    'conversations', 'messages', 'message_sources'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for select to authenticated
       using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

alter table public.file_deletions enable row level security;
revoke all on public.file_deletions from anon, authenticated;
grant all on public.file_deletions to service_role;

revoke execute on function
  public.clean_up_version(),
  public.begin_upload(uuid, uuid, text, text, text, bigint),
  public.finish_upload(uuid, uuid),
  public.claim_version(),
  public.search_chunks(text, extensions.vector, int)
from public, anon, authenticated;
grant execute on function
  public.begin_upload(uuid, uuid, text, text, text, bigint),
  public.finish_upload(uuid, uuid),
  public.claim_version()
to service_role;
grant execute on function
  public.search_chunks(text, extensions.vector, int)
to authenticated;

-- ---------------------------------------------------------- file storage

-- Private, with no access rules: only the backend can reach the files.
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 52428800)
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit;

commit;

-- Make the new tables visible to the API straight away.
notify pgrst, 'reload schema';

select 'Database ready' as result;
