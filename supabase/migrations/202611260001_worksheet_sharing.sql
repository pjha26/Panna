create table public.worksheets (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  created_at timestamptz not null default now()
);

create index worksheets_owner on public.worksheets (owner_id, created_at);

create table public.worksheet_versions (
  id uuid primary key,
  worksheet_id uuid not null references public.worksheets(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  page_path text not null unique,
  questions jsonb not null check (
    jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 15
  ),
  created_at timestamptz not null default now()
);

create index worksheet_versions_worksheet on public.worksheet_versions (worksheet_id);

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.worksheet_versions(id) on delete cascade,
  owner_id text not null,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > created_at)
);

create index share_links_owner on public.share_links (owner_id, created_at desc);
create index share_links_version on public.share_links (version_id);

alter table public.worksheets enable row level security;
alter table public.worksheet_versions enable row level security;
alter table public.share_links enable row level security;

revoke all on public.worksheets, public.worksheet_versions, public.share_links from anon, authenticated;
grant select on public.worksheets, public.worksheet_versions to authenticated;
grant all on public.worksheets, public.worksheet_versions, public.share_links to service_role;

create policy "Teachers read their worksheets"
on public.worksheets for select to authenticated
using (
  (select auth.jwt() -> 'metadata' ->> 'role') = 'teacher'
  and owner_id = (select auth.jwt() ->> 'sub')
);

create policy "Teachers read their own worksheet versions"
on public.worksheet_versions for select to authenticated
using (
  (select auth.jwt() -> 'metadata' ->> 'role') = 'teacher'
  and exists (
    select 1 from public.worksheets
    where worksheets.id = worksheet_id
      and worksheets.owner_id = (select auth.jwt() ->> 'sub')
  )
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('worksheet-pages', 'worksheet-pages', false, 2500000, array['image/jpeg']);

create policy "Teachers read their own worksheet images"
on storage.objects for select to authenticated
using (
  bucket_id = 'worksheet-pages'
  and (select auth.jwt() -> 'metadata' ->> 'role') = 'teacher'
  and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
);

create function public.publish_worksheet(
  p_owner_id text, p_version_id uuid, p_title text, p_page_path text,
  p_questions jsonb, p_token_hash text
)
returns table (link_id uuid, expires_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  new_worksheet_id uuid;
begin
  insert into public.worksheets (owner_id)
  values (p_owner_id) returning id into new_worksheet_id;

  insert into public.worksheet_versions (id, worksheet_id, title, page_path, questions)
  values (p_version_id, new_worksheet_id, p_title, p_page_path, p_questions);

  return query
    insert into public.share_links as link (version_id, owner_id, token_hash, expires_at)
    values (p_version_id, p_owner_id, p_token_hash, now() + interval '7 days')
    returning link.id, link.expires_at;
end;
$$;

revoke execute on function public.publish_worksheet(text, uuid, text, text, jsonb, text)
from public, anon, authenticated;
grant execute on function public.publish_worksheet(text, uuid, text, text, jsonb, text)
to service_role;
