-- APLICAR 174 — relógio e pausas pelo FOB da evacuação (decidido 18/12/2026).
--
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp) no painel do
-- Supabase. Não é o SQL editor do Lovable: esse é a base antiga.
-- Cria employee_fobs, time_punches e punch_settings, e as funções do quiosque.
-- Não lê nem escreve daily_allocations nem attendance_days.
-- Estações: recepção = início do break, produção = fim do break (sem botões).
-- Break por turno: 12 h = 1h15, 8 h = 1h no total (decidido 18/12/2026). Não muda
-- shift_patterns.break_minutes, que é o desconto da folha.
-- Depois, correr VERIFY-174-relogio-e-pausas.sql.

-- ================================================================
-- BLOCO 174
-- 20261218190000_clock_and_break_kiosk.sql
-- ================================================================
-- Clock in, break and clock out at a kiosk, by the evacuation FOB (BLOCO 174).
-- Safe to paste again: tables and indexes are IF NOT EXISTS, functions are replaced.

-- Clock in, break and clock out at a kiosk, by the employee's evacuation FOB.
--
-- The FOB everyone already carries for the fire roll is a 125 kHz EM4100 tag with its
-- number printed on it; a USB reader on a tablet types that number. The kiosk asks the
-- database who it is and records one of four punches against that person.
--
-- A THIRD record, beside the board and the clock. `daily_allocations` is the plan and
-- `attendance_days` is TimeMoto at the door; these punches are neither and correct
-- neither (AGENTS.md: the board and the clock are two separate records). Nothing here
-- reads or writes those two tables.
--
-- Who may do what (mirrored in src/lib/permissions.ts):
--   breaks.kiosk  — the tablet's login: look a FOB up and punch for it, nothing else.
--   breaks.view   — the live panel and the day's punches.
--   breaks.manage — assign FOBs, set the break limit, remove a wrong punch.

-- ---------------------------------------------------------------------------
-- 1. A FOB number as the reader types it and as it is printed
-- ---------------------------------------------------------------------------
-- The reader may pad with zeros ("0012345678") where the printing does not, and a
-- person typing it may leave spaces. Digits only, leading zeros dropped; anything that
-- is not all digits is kept as typed, upper-cased, so an unusual tag still matches itself.
create or replace function public.fob_norm(p text)
returns text
language sql immutable
set search_path = public
as $$
  select case
    when p is null or btrim(p) = '' then null
    when regexp_replace(p, '\s', '', 'g') ~ '^[0-9]+$'
      then coalesce(nullif(ltrim(regexp_replace(p, '\s', '', 'g'), '0'), ''), '0')
    else upper(regexp_replace(p, '\s', '', 'g'))
  end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.employee_fobs (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  fob_number  text not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  constraint employee_fobs_number_normalised check (fob_number = public.fob_norm(fob_number))
);
-- One live owner per FOB. A FOB handed back and given to someone else is the old row
-- switched off and a new row, so who had it on a given day stays answerable.
create unique index if not exists employee_fobs_one_live_owner
  on public.employee_fobs (fob_number) where active;
create index if not exists employee_fobs_employee on public.employee_fobs (employee_id);

create table if not exists public.time_punches (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  kind        text not null check (kind in ('clock_in', 'break_start', 'break_end', 'clock_out')),
  punched_at  timestamptz not null default now(),
  -- 'kiosk' from a FOB; 'auto' for the break_end written when someone clocks out on a break.
  source      text not null default 'kiosk' check (source in ('kiosk', 'auto')),
  fob_number  text,
  device      text,
  created_by  uuid default auth.uid()
);
create index if not exists time_punches_employee_time on public.time_punches (employee_id, punched_at desc);
create index if not exists time_punches_time on public.time_punches (punched_at desc);

-- One row: how much break a shift is entitled to, in total, across all its breaks.
-- Decided 18/12/2026: a 12-hour shift has 1h15, an 8-hour shift 1h. A shift counts as
-- long from `long_shift_from_hours` (10 h), so 9-hour office days get the short one.
--
-- Deliberately NOT shift_patterns.break_minutes: that one is the unpaid break the
-- payroll, the overtime and the period calendar take off the hours on site, and
-- changing it would change pay. This is only what the break panel measures against.
create table if not exists public.punch_settings (
  id                     boolean primary key default true check (id),
  long_shift_break_min   integer not null default 75 check (long_shift_break_min between 1 and 240),
  short_shift_break_min  integer not null default 60 check (short_shift_break_min between 1 and 240),
  long_shift_from_hours  numeric(4,2) not null default 10 check (long_shift_from_hours between 1 and 24),
  updated_at             timestamptz not null default now(),
  updated_by             uuid default auth.uid()
);
insert into public.punch_settings (id) values (true) on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Permissions
-- ---------------------------------------------------------------------------
create or replace function public.can_punch_kiosk(uid uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_action(uid, 'breaks.kiosk', array['admin','manager','production_office_admin','operator']::app_role[]); $$;

create or replace function public.can_view_breaks(uid uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_action(uid, 'breaks.view', array['admin','manager','production_office_admin']::app_role[]); $$;

create or replace function public.can_manage_breaks(uid uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_action(uid, 'breaks.manage', array['admin','manager','production_office_admin']::app_role[]); $$;

alter table public.employee_fobs  enable row level security;
alter table public.time_punches   enable row level security;
alter table public.punch_settings enable row level security;

drop policy if exists employee_fobs_read   on public.employee_fobs;
drop policy if exists employee_fobs_manage on public.employee_fobs;
create policy employee_fobs_read on public.employee_fobs
  for select to authenticated using (public.can_view_breaks(auth.uid()));
create policy employee_fobs_manage on public.employee_fobs
  for all to authenticated
  using (public.can_manage_breaks(auth.uid()))
  with check (public.can_manage_breaks(auth.uid()));

-- Punches are written only through kiosk_punch(). Read by the panel, or by the person
-- whose punches they are; removed (a wrong scan) by whoever manages breaks.
drop policy if exists time_punches_read   on public.time_punches;
drop policy if exists time_punches_delete on public.time_punches;
create policy time_punches_read on public.time_punches
  for select to authenticated
  using (public.can_view_breaks(auth.uid()) or employee_id = public.my_employee_id());
create policy time_punches_delete on public.time_punches
  for delete to authenticated using (public.can_manage_breaks(auth.uid()));

drop policy if exists punch_settings_read   on public.punch_settings;
drop policy if exists punch_settings_manage on public.punch_settings;
create policy punch_settings_read on public.punch_settings
  for select to authenticated using (true);
create policy punch_settings_manage on public.punch_settings
  for update to authenticated
  using (public.can_manage_breaks(auth.uid()))
  with check (public.can_manage_breaks(auth.uid()));

-- ---------------------------------------------------------------------------
-- 4. Where somebody stands
-- ---------------------------------------------------------------------------
-- Only the last 16 hours count, and only what came after the last clock-out: a punch
-- older than that is a forgotten clock-out or a forgotten break, not one still running.
--
-- A break does not need a kiosk clock-in. The shift's own clock-in is usually TimeMoto
-- (the fingerprint at the door), and the break stations — the reception (start) and the
-- production floor (end) — must work for people who never clock in at a kiosk.
--   'break' — the last break punch is a break_start;
--   'in'    — a kiosk clock-in, and not on a break;
--   'off'   — neither.
create or replace function public.punch_state(p_employee uuid)
returns table (state text, since timestamptz)
language sql stable security definer set search_path = public
as $$
  with recent as (
    select id, kind, punched_at from public.time_punches
    where employee_id = p_employee and punched_at > now() - interval '16 hours'
  ), cur as (
    select * from recent
    where punched_at > coalesce((select max(punched_at) from recent where kind = 'clock_out'), '-infinity'::timestamptz)
  )
  select
    case when lb.kind = 'break_start' then 'break' when ci.t is not null then 'in' else 'off' end,
    case when lb.kind = 'break_start' then lb.punched_at when ci.t is not null then lp.punched_at end
  from (select 1) one
  left join lateral (select kind, punched_at from cur where kind in ('break_start', 'break_end')
                     order by punched_at desc, id desc limit 1) lb on true
  left join lateral (select max(punched_at) as t from cur where kind = 'clock_in') ci on true
  left join lateral (select punched_at from cur order by punched_at desc, id desc limit 1) lp on true;
$$;

-- ---------------------------------------------------------------------------
-- 4b. How much break this shift has, and how much is used
-- ---------------------------------------------------------------------------
-- The shift is the employee's rota (`shift_patterns`): its length picks the allowance,
-- and its start (London time, an hour's grace for an early pass) is where this shift's
-- breaks begin to count. Nobody on a rota: the short allowance, counted over 12 hours.
create or replace function public.break_allowance(p_employee uuid)
returns table (allowance_min integer, shift_hours numeric, shift_start timestamptz, has_rota boolean)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_starts time; v_ends time; v_hours numeric; v_set record; v_day date; v_start timestamptz;
begin
  select * into v_set from public.punch_settings where id;
  select sp.starts_at, sp.ends_at into v_starts, v_ends
  from public.employees e join public.shift_patterns sp on sp.id = e.shift_pattern_id
  where e.id = p_employee;
  if v_starts is null or v_ends is null then
    return query select coalesce(v_set.short_shift_break_min, 60), null::numeric, now() - interval '12 hours', false;
    return;
  end if;
  v_hours := round((extract(epoch from (v_ends - v_starts)) / 3600 + 24)::numeric % 24, 2);
  if v_hours = 0 then v_hours := 24; end if;
  v_day := (now() at time zone 'Europe/London')::date;
  v_start := (v_day + v_starts) at time zone 'Europe/London';
  if v_start > now() + interval '1 hour' then
    v_start := ((v_day - 1) + v_starts) at time zone 'Europe/London';
  end if;
  return query select
    case when v_hours >= coalesce(v_set.long_shift_from_hours, 10)
         then coalesce(v_set.long_shift_break_min, 75) else coalesce(v_set.short_shift_break_min, 60) end,
    v_hours, v_start, true;
end;
$$;

-- Minutes of break taken since `p_from`, the one in progress counted to now.
create or replace function public.break_used_minutes(p_employee uuid, p_from timestamptz)
returns integer
language plpgsql stable security definer set search_path = public
as $$
declare
  r record; v_open timestamptz; v_total interval := interval '0';
begin
  for r in
    select kind, punched_at from public.time_punches
    where employee_id = p_employee and punched_at >= p_from and kind in ('break_start', 'break_end')
    order by punched_at, id
  loop
    if r.kind = 'break_start' then v_open := r.punched_at;
    elsif v_open is not null then v_total := v_total + (r.punched_at - v_open); v_open := null;
    end if;
  end loop;
  if v_open is not null then v_total := v_total + greatest(now() - v_open, interval '0'); end if;
  return floor(extract(epoch from v_total) / 60)::integer;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. The kiosk's two calls
-- ---------------------------------------------------------------------------
create or replace function public.kiosk_whois(p_fob text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_emp record;
  v_state record;
  v_allow record;
begin
  if not public.can_punch_kiosk(auth.uid()) then
    raise exception 'This login cannot use the break kiosk' using errcode = '42501';
  end if;
  select e.id, e.full_name into v_emp
  from public.employee_fobs f join public.employees e on e.id = f.employee_id
  where f.active and e.active and f.fob_number = public.fob_norm(p_fob)
  limit 1;
  if v_emp.id is null then return null; end if;
  select * into v_state from public.punch_state(v_emp.id);
  select * into v_allow from public.break_allowance(v_emp.id);
  return jsonb_build_object(
    'employee_id', v_emp.id, 'full_name', v_emp.full_name,
    'state', v_state.state, 'since', v_state.since,
    'allowance_min', v_allow.allowance_min,
    'used_min', public.break_used_minutes(v_emp.id, v_allow.shift_start));
end;
$$;

create or replace function public.kiosk_punch(p_fob text, p_kind text, p_device text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_emp record;
  v_state text;
  v_fob text := public.fob_norm(p_fob);
  v_now timestamptz := clock_timestamp();
begin
  if not public.can_punch_kiosk(auth.uid()) then
    raise exception 'This login cannot use the break kiosk' using errcode = '42501';
  end if;
  if p_kind not in ('clock_in', 'break_start', 'break_end', 'clock_out') then
    raise exception 'Unknown punch: %', p_kind using errcode = '22023';
  end if;
  select e.id, e.full_name into v_emp
  from public.employee_fobs f join public.employees e on e.id = f.employee_id
  where f.active and e.active and f.fob_number = v_fob
  limit 1;
  if v_emp.id is null then
    raise exception 'This FOB is not registered to anyone' using errcode = 'P0002';
  end if;
  -- Two scans of the same person at once must not both pass the check below.
  perform pg_advisory_xact_lock(hashtext('time_punches:' || v_emp.id::text));
  select state into v_state from public.punch_state(v_emp.id);

  if (p_kind = 'clock_in'    and v_state <> 'off')
  or (p_kind = 'break_start' and v_state = 'break')
  or (p_kind = 'break_end'   and v_state <> 'break')
  or (p_kind = 'clock_out'   and v_state = 'off') then
    raise exception '%', case
      when p_kind = 'clock_in'    and v_state = 'break' then 'On a break: end it first'
      when p_kind = 'clock_in'    then 'Already clocked in'
      when p_kind = 'break_start' then 'Already on a break'
      when p_kind = 'break_end'   then 'Not on a break'
      else 'Not clocked in'
    end using errcode = 'P0001';
  end if;

  -- Clocking out from a break ends the break first, at the same moment.
  if p_kind = 'clock_out' and v_state = 'break' then
    insert into public.time_punches (employee_id, kind, punched_at, source, fob_number, device)
    values (v_emp.id, 'break_end', v_now, 'auto', v_fob, left(p_device, 80));
    v_now := v_now + interval '1 millisecond';
  end if;
  insert into public.time_punches (employee_id, kind, punched_at, source, fob_number, device)
  values (v_emp.id, p_kind, v_now, 'kiosk', v_fob, left(p_device, 80));

  return (
    select jsonb_build_object('employee_id', v_emp.id, 'full_name', v_emp.full_name, 'kind', p_kind, 'punched_at', v_now,
                              'allowance_min', a.allowance_min, 'used_min', public.break_used_minutes(v_emp.id, a.shift_start))
    from public.break_allowance(v_emp.id) a
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Names for the panel
-- ---------------------------------------------------------------------------
-- The employees table is read behind workforce.view / employees.view, which the office
-- admin who watches breaks does not hold. The panel needs a name and a department and
-- nothing else, so it gets exactly that, for whoever may see breaks.
create or replace function public.breaks_people()
returns table (id uuid, full_name text, department text, allowance_min integer, shift_hours numeric, shift_start timestamptz, has_rota boolean)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.can_view_breaks(auth.uid()) then
    raise exception 'Not allowed to see clock & breaks' using errcode = '42501';
  end if;
  return query
    select e.id, e.full_name, e.department, a.allowance_min, a.shift_hours, a.shift_start, a.has_rota
    from public.employees e
    cross join lateral public.break_allowance(e.id) a
    where e.active or e.id in (select f.employee_id from public.employee_fobs f where f.active)
    order by e.full_name;
end;
$$;

revoke all on function public.fob_norm(text)                    from public;
revoke all on function public.can_punch_kiosk(uuid)             from public;
revoke all on function public.can_view_breaks(uuid)             from public;
revoke all on function public.can_manage_breaks(uuid)           from public;
revoke all on function public.punch_state(uuid)                 from public;
revoke all on function public.break_allowance(uuid)             from public;
revoke all on function public.break_used_minutes(uuid, timestamptz) from public;
revoke all on function public.kiosk_whois(text)                 from public;
revoke all on function public.kiosk_punch(text, text, text)     from public;
revoke all on function public.breaks_people()                   from public;
grant execute on function public.fob_norm(text)                 to authenticated;
grant execute on function public.can_punch_kiosk(uuid)          to authenticated;
grant execute on function public.can_view_breaks(uuid)          to authenticated;
grant execute on function public.can_manage_breaks(uuid)        to authenticated;
grant execute on function public.kiosk_whois(text)              to authenticated;
grant execute on function public.kiosk_punch(text, text, text)  to authenticated;
grant execute on function public.breaks_people()                to authenticated;
-- punch_state, break_allowance and break_used_minutes read anybody's rota and punches:
-- callable only from the functions above.
-- Supabase's default privileges grant every new function to anon and authenticated
-- directly, which `from public` does not undo: take them back by name.
revoke all on function public.punch_state(uuid)                     from anon, authenticated;
revoke all on function public.break_allowance(uuid)                 from anon, authenticated;
revoke all on function public.break_used_minutes(uuid, timestamptz) from anon, authenticated;
revoke all on function public.fob_norm(text)                        from anon;
revoke all on function public.can_punch_kiosk(uuid)                 from anon;
revoke all on function public.can_view_breaks(uuid)                 from anon;
revoke all on function public.can_manage_breaks(uuid)               from anon;
revoke all on function public.kiosk_whois(text)                     from anon;
revoke all on function public.kiosk_punch(text, text, text)         from anon;
revoke all on function public.breaks_people()                       from anon;
revoke all on public.employee_fobs, public.time_punches, public.punch_settings from anon;

grant select, insert, update, delete on public.employee_fobs  to authenticated;
grant select, delete                 on public.time_punches   to authenticated;
grant select, update                 on public.punch_settings to authenticated;

notify pgrst, 'reload schema';
