-- VIDOnVIDO: shared playlists, before user accounts.
-- Run once in the SQL Editor of the VIDOnVIDO project.
-- No changes to TMDB, Auth, or existing application tables.
begin;
create schema if not exists vnv_private;
revoke all on schema vnv_private from public, anon, authenticated;
create table if not exists vnv_private.shared_playlists (
 id uuid primary key,
 owner_hash text not null,
 payload jsonb,
 updated_at timestamptz not null default now()
);
alter table vnv_private.shared_playlists enable row level security;
revoke all on vnv_private.shared_playlists from public, anon, authenticated;

create or replace function public.vnv_publish_playlist(p_id uuid, p_key text, p_payload jsonb)
returns boolean
language plpgsql security definer set search_path = pg_catalog, vnv_private
as $$
declare existing_hash text; supplied_hash text;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' then raise exception 'Invalid owner key'; end if;
 supplied_hash := encode(sha256(convert_to(p_key,'UTF8')),'hex');
 if p_payload is not null then
  if jsonb_typeof(p_payload) <> 'object'
    or jsonb_typeof(p_payload->'name') is distinct from 'string'
    or length(btrim(p_payload->>'name')) not between 1 and 100
    or jsonb_typeof(p_payload->'movies') is distinct from 'array'
    or octet_length(p_payload::text)>524288 then
   raise exception 'Invalid playlist';
  end if;
  if jsonb_array_length(p_payload->'movies')>500 then raise exception 'Maximum 500 titles'; end if;
  -- Only the public playlist envelope is stored, never account data.
  p_payload := jsonb_build_object('name',p_payload->>'name','description',left(coalesce(p_payload->>'description',''),2000),'movies',p_payload->'movies');
 end if;
 -- Serialize inserts/updates and cap this pre-account sharing service.
 perform pg_advisory_xact_lock(183720194);
 select owner_hash into existing_hash from vnv_private.shared_playlists where id=p_id;
 if found then
  if existing_hash <> supplied_hash then raise exception 'Not permitted'; end if;
  -- Keep the hash on deletion so a revoked link cannot be taken over.
  update vnv_private.shared_playlists set payload=p_payload,updated_at=now() where id=p_id;
 else
  if p_payload is null then return true; end if;
  if (select count(*) from vnv_private.shared_playlists)>=1000 then raise exception 'Sharing capacity reached'; end if;
  insert into vnv_private.shared_playlists(id,owner_hash,payload) values(p_id,supplied_hash,p_payload);
 end if;
 return true;
end;
$$;
create or replace function public.vnv_read_playlist(p_id uuid)
returns jsonb
language sql stable security definer set search_path = pg_catalog, vnv_private
as $$ select payload from vnv_private.shared_playlists where id=p_id $$;
revoke all on function public.vnv_publish_playlist(uuid,text,jsonb) from public;
revoke all on function public.vnv_read_playlist(uuid) from public;
grant execute on function public.vnv_publish_playlist(uuid,text,jsonb) to anon, authenticated;
grant execute on function public.vnv_read_playlist(uuid) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
