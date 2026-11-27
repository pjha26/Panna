alter table public.worksheet_versions
  add column extra_page_paths text[] not null default '{}',
  add constraint worksheet_versions_page_count check (cardinality(extra_page_paths) <= 11);

create function public.publish_worksheet_with_pages(
  p_owner_id text, p_version_id uuid, p_title text, p_page_path text,
  p_extra_page_paths text[], p_questions jsonb, p_token_hash text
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

  insert into public.worksheet_versions (id, worksheet_id, title, page_path, extra_page_paths, questions)
  values (p_version_id, new_worksheet_id, p_title, p_page_path, p_extra_page_paths, p_questions);

  return query
    insert into public.share_links as link (version_id, owner_id, token_hash, expires_at)
    values (p_version_id, p_owner_id, p_token_hash, now() + interval '7 days')
    returning link.id, link.expires_at;
end;
$$;

revoke execute on function public.publish_worksheet_with_pages(text, uuid, text, text, text[], jsonb, text)
from public, anon, authenticated;
grant execute on function public.publish_worksheet_with_pages(text, uuid, text, text, text[], jsonb, text)
to service_role;
