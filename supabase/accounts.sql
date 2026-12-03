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
commit;
