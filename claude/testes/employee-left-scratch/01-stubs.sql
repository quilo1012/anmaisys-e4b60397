-- The shapes BLOCO 200 reads, as they are in production (22/12/2026).
create extension if not exists pgcrypto;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
do $$ begin create role authenticator noinherit; exception when duplicate_object then null; end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table auth.users (id uuid primary key, email text, banned_until timestamptz);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade, refreshed_at timestamp);
create table auth.refresh_tokens (id bigserial primary key, token text, user_id varchar(255), revoked boolean default false, session_id uuid references auth.sessions(id) on delete cascade);
create type public.app_role as enum ('admin','manager','production_office_admin','supervisor','employee','operator','maintenance_manager','warehouse');
create table public.user_roles (id uuid primary key default gen_random_uuid(), user_id uuid not null, role app_role not null);
create function public.has_role(_uid uuid, _role app_role) returns boolean language sql stable as $$ select exists (select 1 from public.user_roles where user_id = _uid and role = _role) $$;
create function public.has_action(_uid uuid, _action text, _baseline app_role[]) returns boolean language sql stable as $$ select exists (select 1 from public.user_roles where user_id = _uid and role = any(_baseline)) $$;
create function public.is_operator_chat_admin(uid uuid) returns boolean language sql stable as $$ select false $$;
create table public.profiles (id uuid primary key, name text, email text, active boolean default true, labor_rate numeric, production_line text);
create table public.employees (id uuid primary key default gen_random_uuid(), full_name text, user_id uuid unique, active boolean default true, left_on date, department text);
create table public.attendance_days (id uuid primary key default gen_random_uuid(), employee_id uuid references public.employees(id), work_date date, minutes integer);
create table public.overtime_responses (id uuid primary key default gen_random_uuid(), employee_id uuid references public.employees(id), decision text);
create table public.payroll_lines (id uuid primary key default gen_random_uuid(), employee_id uuid references public.employees(id), amount numeric);
create table public.chat_groups (id uuid primary key default gen_random_uuid(), name text);
create table public.chat_group_members (group_id uuid, user_id uuid, role text default 'member', added_by uuid, joined_at timestamptz default now(), left_at timestamptz, removed_by uuid, last_read_at timestamptz, primary key (group_id, user_id));
create table public.chat_group_events (id uuid primary key default gen_random_uuid(), group_id uuid, actor_id uuid, action text check (action in ('created','member_added','member_removed','role_changed','details_changed')), target_user_id uuid, detail jsonb, at timestamptz not null default now());
create table public.chat_group_messages (id uuid primary key default gen_random_uuid(), group_id uuid, sender_id uuid, body text);
create table public.direct_messages (id uuid primary key default gen_random_uuid(), sender_id uuid, recipient_id uuid, body text);
create table public.communication_connection_leases (user_id uuid, auth_session_id uuid, tab_id uuid, expires_at timestamptz);
create table public.communication_presence_changes (user_id uuid primary key, revision uuid not null default gen_random_uuid());
create table public.push_subscriptions (id uuid primary key default gen_random_uuid(), user_id uuid, endpoint text);
-- The two profile guards as production has them (BLOCO 200 replaces both).
create function public.protect_profile_fields() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.has_role(auth.uid(), 'admin') and not public.has_role(auth.uid(), 'manager') then
    new.active := old.active; new.email := old.email;
  end if;
  return new;
end; $$;
create function public.guard_profile_sensitive() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'manager') then return new; end if;
  new.active := old.active; new.email := old.email; return new;
end; $$;
create trigger protect_profile_fields before update on public.profiles for each row execute function public.protect_profile_fields();
create trigger trg_guard_profile_sensitive before update on public.profiles for each row execute function public.guard_profile_sensitive();
-- Grants as Supabase has them, so the tests can run as a signed-in user.
grant usage on schema public, auth to authenticated, anon;
grant select, insert, update on all tables in schema public to authenticated;
alter table public.direct_messages enable row level security;
create policy dm_insert on public.direct_messages for insert to authenticated with check (auth.uid() = sender_id);
create policy dm_read on public.direct_messages for select to authenticated using (auth.uid() in (sender_id, recipient_id));
