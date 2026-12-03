-- Execute once in the VIDOnVIDO project SQL editor. No existing catalog is deleted.
begin;
create table if not exists public.vnv_profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
 created_at timestamptz not null default now()
);
alter table public.vnv_profiles enable row level security;
revoke all on public.vnv_profiles from anon, authenticated;
grant select on public.vnv_profiles to authenticated;
drop policy if exists vnv_profile_self on public.vnv_profiles;
create policy vnv_profile_self on public.vnv_profiles for select to authenticated using ((select auth.uid())=id);
create or replace function public.vnv_create_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.vnv_profiles(id,username) values(new.id,lower(trim(new.raw_user_meta_data->>'username')));
 return new;
end; $$;
revoke all on function public.vnv_create_profile() from public,anon,authenticated;
drop trigger if exists vnv_profile_created on auth.users;
create trigger vnv_profile_created after insert on auth.users for each row execute function public.vnv_create_profile();
-- Only the server can resolve the e-mail. Never grant this RPC to the browser.
create or replace function public.vnv_login_email(p_username text) returns text
language sql security definer set search_path='' as $$
 select u.email::text from public.vnv_profiles p join auth.users u on u.id=p.id where p.username=p_username;
$$;
revoke all on function public.vnv_login_email(text) from public,anon,authenticated;
grant execute on function public.vnv_login_email(text) to service_role;
-- Durable username throttling, shared by all Edge Function instances.
create table if not exists public.vnv_login_attempts(bucket text primary key,started_at timestamptz not null,attempts int not null);
alter table public.vnv_login_attempts enable row level security;
revoke all on public.vnv_login_attempts from public,anon,authenticated;
create or replace function public.vnv_allow_login(p_bucket text) returns boolean
language plpgsql security definer set search_path='' as $$
declare count_attempts int;
begin
 delete from public.vnv_login_attempts where started_at < now()-interval '1 day';
 insert into public.vnv_login_attempts values(p_bucket,now(),1)
 on conflict(bucket) do update set
 attempts=case when vnv_login_attempts.started_at<now()-interval '5 minutes' then 1 else vnv_login_attempts.attempts+1 end,
 started_at=case when vnv_login_attempts.started_at<now()-interval '5 minutes' then now() else vnv_login_attempts.started_at end
 returning attempts into count_attempts;
 return count_attempts<=10;
end; $$;
revoke all on function public.vnv_allow_login(text) from public,anon,authenticated;
grant execute on function public.vnv_allow_login(text) to service_role;
-- One private catalog per authenticated account. Versions prevent stale overwrites.
create table if not exists public.vnv_catalogs (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null default 0,
 payload jsonb not null default '{"db":{"version":1,"items":[],"playlists":[]},"owners":{}}'::jsonb,
 updated_at timestamptz not null default now()
);
alter table public.vnv_catalogs enable row level security;
revoke all on public.vnv_catalogs from public,anon,authenticated;
grant select on public.vnv_catalogs to authenticated;
drop policy if exists vnv_catalog_self on public.vnv_catalogs;
create policy vnv_catalog_self on public.vnv_catalogs for select to authenticated using ((select auth.uid())=user_id);
create or replace function public.vnv_get_catalog() returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 insert into public.vnv_catalogs(user_id) values(auth.uid()) on conflict do nothing;
 select jsonb_build_object('revision',revision,'payload',payload) into result from public.vnv_catalogs where user_id=auth.uid();
 return result;
end; $$;
create or replace function public.vnv_put_catalog(p_revision bigint,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_payload is null or octet_length(p_payload::text)>5242880
 or coalesce(jsonb_typeof(p_payload->'db'->'items'),'')<>'array'
 or coalesce(jsonb_typeof(p_payload->'db'->'playlists'),'')<>'array'
 or coalesce(p_payload->'db'->>'version','')<>'1'
 or coalesce(jsonb_typeof(p_payload->'owners'),'')<>'object'
 then raise exception 'Invalid catalog payload or catalog exceeds 5 MB'; end if;
 update public.vnv_catalogs set payload=p_payload,revision=revision+1,updated_at=now()
 where user_id=auth.uid() and revision=p_revision
 returning jsonb_build_object('revision',revision,'payload',payload) into result;
 if result is null then raise sqlstate 'PT409' using message='Catalog changed on another device'; end if;
 return result;
end; $$;
revoke all on function public.vnv_get_catalog() from public,anon;
revoke all on function public.vnv_put_catalog(bigint,jsonb) from public,anon;
grant execute on function public.vnv_get_catalog() to authenticated;
grant execute on function public.vnv_put_catalog(bigint,jsonb) to authenticated;
commit;
