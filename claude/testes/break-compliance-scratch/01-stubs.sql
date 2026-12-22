create extension if not exists pgcrypto;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create type public.app_role as enum ('admin','manager','production_office_admin','supervisor','employee','operator');
create table public.user_roles (id uuid primary key default gen_random_uuid(), user_id uuid not null, role app_role not null);
create function public.has_action(_uid uuid, _action text, _baseline app_role[]) returns boolean language sql stable as $$
  select exists (select 1 from public.user_roles where user_id = _uid and role = any(_baseline)) $$;
create function public.can_view_breaks(uid uuid) returns boolean language sql stable as $$ select public.has_action(uid, 'breaks.view', array['admin','manager','production_office_admin']::app_role[]) $$;
create function public.is_owner(uid uuid) returns boolean language sql stable as $$ select false $$;
create table public.shift_patterns (id uuid primary key default gen_random_uuid(), starts_at time, ends_at time);
create table public.employees (id uuid primary key default gen_random_uuid(), full_name text, department text, shift_pattern_id uuid references public.shift_patterns(id), user_id uuid, active boolean default true);
create function public.my_employee_id() returns uuid language sql stable as $$ select id from public.employees where user_id = auth.uid() $$;
create table public.daily_allocations (id uuid primary key default gen_random_uuid(), employee_id uuid, on_date date, shift text, status text, updated_at timestamptz default now());
create table public.overtime_requests (id uuid primary key default gen_random_uuid(), on_date date, starts_at time, ends_at time, status text default 'open');
create table public.overtime_responses (id uuid primary key default gen_random_uuid(), request_id uuid, employee_id uuid, answer text, decision text);
create table public.overtime_outcomes (id uuid primary key default gen_random_uuid(), response_id uuid, outcome text);
create table public.profiles (id uuid primary key, name text);
create table public.punch_settings (id boolean primary key default true check (id), long_shift_break_min integer not null default 75, short_shift_break_min integer not null default 60, long_shift_from_hours numeric(4,2) not null default 10, updated_at timestamptz default now(), updated_by uuid);
insert into public.punch_settings default values;
create table public.time_punches (id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id) on delete cascade, kind text not null, punched_at timestamptz not null, source text not null default 'kiosk', note text);
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, wo_id uuid, title text, body text, priority text, action_url text, read_at timestamptz, created_at timestamptz default now(), kind text);
create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command; select 1::bigint $$;
-- What BLOCO 196's kiosk check reads (not exercised here).
create function public.can_punch_kiosk(uid uuid) returns boolean language sql stable as $$ select true $$;
create function public.kiosk_person(code text) returns table (id uuid, full_name text) language sql stable as $$ select null::uuid, null::text where false $$;
-- What BLOCO 199 reads.
create table if not exists public.push_subscriptions (id uuid primary key default gen_random_uuid(), user_id uuid);
create or replace function public.can_manage_breaks(uid uuid) returns boolean language sql stable as $$ select public.has_action(uid, 'breaks.manage', array['admin','manager','production_office_admin']::app_role[]) $$;
