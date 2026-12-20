-- BLOCO 190 — Break compliance: ocorrências, decisões do supervisor, correções e auditoria.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do 174 a 189. Clock in / clock out ficam desligados no quiosque.

-- ================================================================
-- BLOCO 190
-- 20261220210000_break_compliance.sql
-- ================================================================
-- Break compliance (BLOCO 190), 20/12/2026.
--
-- An extension of Clock & breaks (BLOCO 174 onwards), not a replacement. The kiosk, the
-- punches, `kiosk_punch`, `breaks_report` and the Now list stay exactly as they are; this
-- block only READS the punches and writes its own tables beside them.
--
-- What it adds:
--   1. Settings, on the one `punch_settings` row (so they survive any restart):
--        near_shift_end_min    the Near Shift End window, default 10 min
--        recurring_threshold   occurrences that make a pattern, default 3
--        recurring_period_days ... within this many days, default 30
--        clock_punches_enabled clock in / clock out at the kiosk, OFF for now
--      The break allowance itself is still `long_shift_break_min` (75) /
--      `short_shift_break_min` (60), as BLOCO 174 decided; nothing about it changes.
--   2. `break_compliance_occurrences`: one row per thing a supervisor must look at —
--        over_allowance    the shift's breaks passed the allowance + tolerance
--                          (the same rule as `src/lib/breakRule.ts`: 5 min per break, up to 3)
--        near_shift_end    a break started inside the Near Shift End window, or after the end
--        beyond_shift_end  a break started earlier but ran past the end of the shift
--      "The end of the shift" is the rota's end (overnight shifts end the next morning),
--      moved later by an APPROVED overtime ask (`overtime_responses.decision = 'accepted'`)
--      that runs on from it. A board row with status 'overtime' is NOT approval
--      (AGENTS.md) and does not move anything.
--      Statuses: open, approved_exception, registration_error, rejected. "Recurring
--      pattern" is not a status: it is everyone with at least `recurring_threshold`
--      open or rejected occurrences in the last `recurring_period_days`.
--   3. `break_registration_corrections`: a supervisor's corrected break start/end. The
--      punch is NEVER rewritten: the original time stays in `time_punches` and is copied
--      here beside the corrected one. Compliance is counted on the corrected time.
--   4. `break_compliance_audit`: append-only. Every detection, decision, correction,
--      settings change, and every punch removed (with the whole removed row) is here.
--   5. A monitor (`break_compliance_scan`) every 5 minutes by pg_cron, and whenever the
--      dashboard opens. It never touches the kiosk path, so it can never stop anybody
--      from taking a break.
--
-- Nothing here reads or writes `attendance_days`; `daily_allocations` is only READ, for
-- the shift of somebody with no rota times (AGENTS.md: the board and the clock are two
-- separate records). Occurrences and audit rows are never deleted.

-- ---------------------------------------------------------------------------
-- 1. Settings
-- ---------------------------------------------------------------------------
alter table public.punch_settings
  add column if not exists near_shift_end_min    integer not null default 10,
  add column if not exists recurring_threshold   integer not null default 3,
  add column if not exists recurring_period_days integer not null default 30,
  add column if not exists clock_punches_enabled boolean not null default false;

do $$ begin
  alter table public.punch_settings drop constraint if exists punch_settings_near_shift_end_min_check;
  alter table public.punch_settings add constraint punch_settings_near_shift_end_min_check check (near_shift_end_min between 0 and 120);
  alter table public.punch_settings drop constraint if exists punch_settings_recurring_threshold_check;
  alter table public.punch_settings add constraint punch_settings_recurring_threshold_check check (recurring_threshold between 1 and 50);
  alter table public.punch_settings drop constraint if exists punch_settings_recurring_period_days_check;
  alter table public.punch_settings add constraint punch_settings_recurring_period_days_check check (recurring_period_days between 1 and 365);
end $$;

-- ---------------------------------------------------------------------------
-- 2. Who reviews: a supervisor decision is its own permission
-- ---------------------------------------------------------------------------
-- breaks.review — decide on occurrences and correct registrations. Mirrored in
-- src/lib/permissions.ts. The Permissions screen can give it to a supervisor role.
create or replace function public.can_review_breaks(uid uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_action(uid, 'breaks.review', array['admin','manager','production_office_admin']::app_role[]); $$;

revoke all on function public.can_review_breaks(uuid) from public, anon;
grant execute on function public.can_review_breaks(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.break_compliance_occurrences (
  id                  uuid primary key default gen_random_uuid(),
  -- One per shift for over_allowance, one per break for the shift-end kinds.
  dedupe_key          text not null unique,
  employee_id         uuid not null references public.employees(id) on delete restrict,
  kind                text not null check (kind in ('over_allowance', 'near_shift_end', 'beyond_shift_end')),
  work_date           date not null,
  shift_start         timestamptz not null,
  shift_end           timestamptz not null,
  effective_end       timestamptz not null,
  overtime_request_id uuid,
  break_start_id      uuid not null,
  break_end_id        uuid,
  -- The facts when it was detected. Never changed.
  original            jsonb not null,
  -- The facts at the last scan while it was open (a break still running grows).
  latest              jsonb not null,
  status              text not null default 'open'
                        check (status in ('open', 'approved_exception', 'registration_error', 'rejected')),
  justification       text,
  decided_at          timestamptz,
  decided_by          uuid,
  detected_at         timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists break_compliance_occurrences_employee on public.break_compliance_occurrences (employee_id, work_date desc);
create index if not exists break_compliance_occurrences_status on public.break_compliance_occurrences (status, work_date desc);

create table if not exists public.break_registration_corrections (
  id              uuid primary key default gen_random_uuid(),
  occurrence_id   uuid not null references public.break_compliance_occurrences(id) on delete restrict,
  employee_id     uuid not null,
  -- The break is known by its start punch, which exists even when it was never ended.
  break_start_id  uuid not null,
  field           text not null check (field in ('break_start', 'break_end')),
  original_value  timestamptz,
  corrected_value timestamptz not null,
  justification   text not null,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index if not exists break_registration_corrections_break on public.break_registration_corrections (break_start_id, field, created_at desc);

create table if not exists public.break_compliance_audit (
  id            uuid primary key default gen_random_uuid(),
  at            timestamptz not null default now(),
  actor         uuid default auth.uid(),
  action        text not null check (action in ('detected', 'decision', 'correction', 'settings_changed', 'punch_removed')),
  occurrence_id uuid,
  employee_id   uuid,
  from_status   text,
  to_status     text,
  justification text,
  details       jsonb not null default '{}'::jsonb
);
create index if not exists break_compliance_audit_occurrence on public.break_compliance_audit (occurrence_id, at desc);
create index if not exists break_compliance_audit_employee on public.break_compliance_audit (employee_id, at desc);
create index if not exists break_compliance_audit_at on public.break_compliance_audit (at desc);

alter table public.break_compliance_occurrences   enable row level security;
alter table public.break_registration_corrections enable row level security;
alter table public.break_compliance_audit         enable row level security;

-- Read by whoever sees or reviews breaks. Written only by the functions below.
drop policy if exists break_compliance_occurrences_read on public.break_compliance_occurrences;
create policy break_compliance_occurrences_read on public.break_compliance_occurrences
  for select to authenticated using (public.can_view_breaks(auth.uid()) or public.can_review_breaks(auth.uid()));
drop policy if exists break_registration_corrections_read on public.break_registration_corrections;
create policy break_registration_corrections_read on public.break_registration_corrections
  for select to authenticated using (public.can_view_breaks(auth.uid()) or public.can_review_breaks(auth.uid()));
drop policy if exists break_compliance_audit_read on public.break_compliance_audit;
create policy break_compliance_audit_read on public.break_compliance_audit
  for select to authenticated using (public.can_view_breaks(auth.uid()) or public.can_review_breaks(auth.uid()));

revoke all on public.break_compliance_occurrences, public.break_registration_corrections, public.break_compliance_audit from anon;
revoke insert, update, delete, truncate on public.break_compliance_occurrences, public.break_registration_corrections, public.break_compliance_audit from authenticated;
grant select on public.break_compliance_occurrences, public.break_registration_corrections, public.break_compliance_audit to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Nothing is deleted, nothing original is rewritten
-- ---------------------------------------------------------------------------
create or replace function public.break_compliance_append_only()
returns trigger language plpgsql set search_path = public
as $$
begin
  raise exception '% rows are never changed or deleted', tg_table_name using errcode = '42501';
end;
$$;

drop trigger if exists break_compliance_audit_append_only on public.break_compliance_audit;
create trigger break_compliance_audit_append_only before update or delete on public.break_compliance_audit
  for each row execute function public.break_compliance_append_only();
drop trigger if exists break_registration_corrections_append_only on public.break_registration_corrections;
create trigger break_registration_corrections_append_only before update or delete on public.break_registration_corrections
  for each row execute function public.break_compliance_append_only();
drop trigger if exists break_compliance_occurrences_never_deleted on public.break_compliance_occurrences;
create trigger break_compliance_occurrences_never_deleted before delete on public.break_compliance_occurrences
  for each row execute function public.break_compliance_append_only();

-- An occurrence's status moves; what was detected does not.
create or replace function public.break_compliance_keep_original()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.dedupe_key is distinct from old.dedupe_key
     or new.employee_id is distinct from old.employee_id
     or new.kind is distinct from old.kind
     or new.work_date is distinct from old.work_date
     or new.shift_start is distinct from old.shift_start
     or new.break_start_id is distinct from old.break_start_id
     or new.original is distinct from old.original
     or new.detected_at is distinct from old.detected_at then
    raise exception 'What was detected is never rewritten' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists break_compliance_occurrences_keep_original on public.break_compliance_occurrences;
create trigger break_compliance_occurrences_keep_original before update on public.break_compliance_occurrences
  for each row execute function public.break_compliance_keep_original();

-- A punch removed through the existing "Remove punch" button keeps working as before,
-- but the whole row is kept in the audit, with who removed it.
create or replace function public.break_compliance_punch_removed()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.break_compliance_audit (action, employee_id, details)
  values ('punch_removed', old.employee_id, jsonb_build_object('punch', to_jsonb(old)));
  return old;
end;
$$;

drop trigger if exists time_punches_removed_are_kept on public.time_punches;
create trigger time_punches_removed_are_kept after delete on public.time_punches
  for each row execute function public.break_compliance_punch_removed();

create or replace function public.break_compliance_settings_changed()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if to_jsonb(new) - 'updated_at' - 'updated_by' is distinct from to_jsonb(old) - 'updated_at' - 'updated_by' then
    insert into public.break_compliance_audit (action, details)
    values ('settings_changed', jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new)));
  end if;
  return new;
end;
$$;

drop trigger if exists punch_settings_changes_are_audited on public.punch_settings;
create trigger punch_settings_changes_are_audited after update on public.punch_settings
  for each row execute function public.break_compliance_settings_changed();

-- Clock in / clock out stay off for now (owner, 20/12/2026). The structure is all there
-- — the kinds, `punch_state`, the kiosk buttons — and `clock_punches_enabled` turns it
-- on. Only a kiosk clock punch is refused: breaks are never touched, and an admin
-- correction (source 'admin') still goes through.
create or replace function public.time_punches_clock_switch()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.kind in ('clock_in', 'clock_out') and new.source = 'kiosk'
     and not coalesce((select s.clock_punches_enabled from public.punch_settings s where s.id), false) then
    raise exception 'Clock in and clock out are switched off for now. Breaks work as usual.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists time_punches_clock_switch on public.time_punches;
create trigger time_punches_clock_switch before insert on public.time_punches
  for each row execute function public.time_punches_clock_switch();

-- ---------------------------------------------------------------------------
-- 5. The shift a break belongs to
-- ---------------------------------------------------------------------------
-- The same tolerance as src/lib/breakRule.ts (TOLERANCE_PER_BREAK_MIN = 5,
-- TOLERATED_BREAKS = 3). A test keeps the two together.
create or replace function public.break_limit_min(p_allowance integer, p_breaks integer)
returns integer language sql immutable set search_path = public
as $$ select p_allowance + 5 * least(greatest(coalesce(p_breaks, 0), 0), 3); $$;

-- The rota's start and end (London time), on the day that puts the break inside or
-- nearest the shift: a night shift 18:00–06:00 keeps its 02:00 break on the day it
-- began. Somebody with no rota times takes the board's shift that day (Night 18–06,
-- otherwise 06–18), and nobody on the board the time of day. An approved overtime ask
-- that runs on from the shift (starting no more than 30 min after it ends) moves the
-- effective end; an approved ask on its own, nearer the break than the rota shift, is
-- the shift.
create or replace function public.break_shift_for(p_employee uuid, p_at timestamptz)
returns table (work_date date, shift_start timestamptz, shift_end timestamptz, effective_end timestamptz,
               overtime_request_id uuid, allowance_min integer, shift_hours numeric, basis text)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
  v_set    record;
  v_starts time;
  v_ends   time;
  v_shift  text;
  v_basis  text := 'rota';
  v_local  timestamp := p_at at time zone 'Europe/London';
  v_hours  numeric;
  v_d      date;
  v_s      timestamptz;
  v_e      timestamptz;
  v_dist   interval;
  v_bs     timestamptz;
  v_be     timestamptz;
  v_bdist  interval;
  v_eff    timestamptz;
  v_ot_id  uuid;
  v_ot     record;
  v_allow  integer;
begin
  select * into v_set from public.punch_settings s where s.id;
  select sp.starts_at, sp.ends_at into v_starts, v_ends
  from public.employees e join public.shift_patterns sp on sp.id = e.shift_pattern_id
  where e.id = p_employee;

  if v_starts is null or v_ends is null then
    select d.shift into v_shift from public.daily_allocations d
    where d.employee_id = p_employee and d.on_date = (v_local - interval '6 hours')::date
    order by (d.status in ('assigned', 'overtime')) desc, d.updated_at desc nulls last
    limit 1;
    if v_shift is null then
      v_basis := 'default';
      v_shift := case when extract(hour from v_local) >= 6 and extract(hour from v_local) < 18 then 'Day' else 'Night' end;
    else
      v_basis := 'board';
    end if;
    if lower(v_shift) like 'night%' then v_starts := time '18:00'; v_ends := time '06:00';
    else v_starts := time '06:00'; v_ends := time '18:00'; end if;
  end if;

  v_hours := round((extract(epoch from (v_ends - v_starts)) / 3600 + 24)::numeric % 24, 2);
  if v_hours = 0 then v_hours := 24; end if;

  foreach v_d in array array[v_local::date - 1, v_local::date] loop
    v_s := (v_d + v_starts) at time zone 'Europe/London';
    v_e := v_s + (v_hours::float8) * interval '1 hour';
    v_dist := case when p_at < v_s then v_s - p_at when p_at > v_e then p_at - v_e else interval '0' end;
    if v_bdist is null or v_dist <= v_bdist then
      v_bdist := v_dist; v_bs := v_s; v_be := v_e;
    end if;
  end loop;
  v_eff := v_be;

  for v_ot in
    select q.id,
           ((q.on_date + q.starts_at) at time zone 'Europe/London') as s,
           ((q.on_date + q.starts_at) at time zone 'Europe/London')
             + case when q.ends_at > q.starts_at then q.ends_at - q.starts_at
                    else (q.ends_at - q.starts_at) + interval '24 hours' end as e
    from public.overtime_responses r
    join public.overtime_requests q on q.id = r.request_id
    where r.employee_id = p_employee
      and r.decision = 'accepted'
      and q.status <> 'cancelled'
      and q.on_date between v_local::date - 1 and v_local::date + 1
      and not exists (select 1 from public.overtime_outcomes o
                      where o.response_id = r.id
                        and o.outcome in ('no_show', 'called_sick', 'cancelled_in_time', 'cancelled_late'))
    order by 2
  loop
    if v_ot.s <= v_be + interval '30 minutes' and v_ot.e > v_be and v_ot.s >= v_bs then
      -- Runs on from the shift: the shift now ends later.
      if v_ot.e > v_eff then v_eff := v_ot.e; v_ot_id := v_ot.id; end if;
    elsif (v_ot.s > v_be + interval '30 minutes' or v_ot.e < v_bs)
      and (case when p_at < v_ot.s then v_ot.s - p_at when p_at > v_ot.e then p_at - v_ot.e else interval '0' end) < v_bdist then
      -- Overtime on its own (a day off), nearer the break: it is the shift.
      v_bdist := case when p_at < v_ot.s then v_ot.s - p_at when p_at > v_ot.e then p_at - v_ot.e else interval '0' end;
      v_bs := v_ot.s; v_be := v_ot.e; v_eff := v_ot.e; v_ot_id := v_ot.id;
      v_basis := 'overtime';
      v_hours := round((extract(epoch from (v_ot.e - v_ot.s)) / 3600)::numeric, 2);
    end if;
  end loop;

  -- The allowance as break_allowance() gives it: by the rota's length, the short one
  -- with no rota. An overtime-only shift goes by its own length.
  v_allow := case
    when v_basis in ('rota', 'overtime') and v_hours >= coalesce(v_set.long_shift_from_hours, 10)
      then coalesce(v_set.long_shift_break_min, 75)
    else coalesce(v_set.short_shift_break_min, 60) end;

  return query select (v_bs at time zone 'Europe/London')::date, v_bs, v_be, v_eff, v_ot_id, v_allow, v_hours, v_basis;
end;
$$;

-- Each break once: its start punch and the end punch after it, with a supervisor's
-- latest correction applied on top. The punches themselves are never changed.
create or replace function public.break_pairs(p_from timestamptz, p_to timestamptz, p_employee uuid)
returns table (employee_id uuid, start_id uuid, end_id uuid, orig_start timestamptz, orig_end timestamptz,
               start_at timestamptz, end_at timestamptz, corrected boolean, end_source text)
language sql stable security definer set search_path = public
as $$
  with ev as (
    select t.id, t.employee_id, t.kind, t.punched_at,
           lead(t.kind)       over w as next_kind,
           lead(t.punched_at) over w as next_at,
           lead(t.id)         over w as next_id,
           lead(t.source)     over w as next_source
    from public.time_punches t
    where t.kind in ('break_start', 'break_end')
      and t.punched_at >= p_from - interval '1 day'
      and t.punched_at <  p_to + interval '1 day'
      and (p_employee is null or t.employee_id = p_employee)
    window w as (partition by t.employee_id order by t.punched_at, t.id)
  ), p as (
    select e.employee_id, e.id as start_id,
           case when e.next_kind = 'break_end' then e.next_id end as end_id,
           e.punched_at as orig_start,
           case when e.next_kind = 'break_end' then e.next_at end as orig_end,
           case when e.next_kind = 'break_end' then e.next_source end as end_source
    from ev e
    where e.kind = 'break_start' and e.punched_at >= p_from and e.punched_at < p_to
  )
  select p.employee_id, p.start_id, p.end_id, p.orig_start, p.orig_end,
         coalesce(cs.corrected_value, p.orig_start),
         coalesce(ce.corrected_value, p.orig_end),
         (cs.corrected_value is not null or ce.corrected_value is not null),
         p.end_source
  from p
  left join lateral (
    select c.corrected_value from public.break_registration_corrections c
    where c.break_start_id = p.start_id and c.field = 'break_start'
    order by c.created_at desc limit 1
  ) cs on true
  left join lateral (
    select c.corrected_value from public.break_registration_corrections c
    where c.break_start_id = p.start_id and c.field = 'break_end'
    order by c.created_at desc limit 1
  ) ce on true;
$$;

-- Every break in the range, with its shift and where the shift stands. A break nobody
-- ended for 16 hours is a forgotten end and counts nothing (as breakReport.ts does);
-- one still running counts to now.
create or replace function public.break_compliance_rows(p_from date, p_to date, p_employee uuid)
returns table (
  employee_id uuid, work_date date, shift_start timestamptz, shift_end timestamptz, effective_end timestamptz,
  overtime_request_id uuid, basis text, allowance_min integer,
  start_id uuid, end_id uuid, orig_start timestamptz, orig_end timestamptz, start_at timestamptz, end_at timestamptz,
  corrected boolean, forgotten boolean, minutes integer, break_no integer, shift_breaks integer,
  shift_used_min integer, used_so_far integer, limit_min integer, standing text,
  near_end boolean, beyond_end boolean, window_min integer
)
language sql stable security definer set search_path = public
as $$
  with st as (
    select coalesce((select s.near_shift_end_min from public.punch_settings s where s.id), 10) as window_min
  ), b as (
    select bp.employee_id, bp.start_id, bp.end_id, bp.orig_start, bp.orig_end, bp.start_at, bp.end_at, bp.corrected,
           sh.work_date, sh.shift_start, sh.shift_end, sh.effective_end, sh.overtime_request_id, sh.basis, sh.allowance_min,
           (bp.end_at is null and now() - bp.start_at >= interval '16 hours') as forgotten,
           greatest(0, case
             when bp.end_at is not null then floor(extract(epoch from (bp.end_at - bp.start_at)) / 60)
             when now() - bp.start_at < interval '16 hours' then floor(extract(epoch from (now() - bp.start_at)) / 60)
             else 0 end)::integer as minutes
    from public.break_pairs(
           ((p_from::timestamp) at time zone 'Europe/London') - interval '12 hours',
           (((p_to + 1)::timestamp) at time zone 'Europe/London') + interval '12 hours',
           p_employee) bp
    cross join lateral public.break_shift_for(bp.employee_id, bp.start_at) sh
  ), w as (
    select b.*,
           (row_number() over (partition by b.employee_id, b.shift_start order by b.start_at, b.start_id))::integer as break_no,
           (count(*) over (partition by b.employee_id, b.shift_start))::integer as shift_breaks,
           (sum(b.minutes) over (partition by b.employee_id, b.shift_start))::integer as shift_used_min,
           (sum(b.minutes) over (partition by b.employee_id, b.shift_start order by b.start_at, b.start_id
                                 rows between unbounded preceding and current row))::integer as used_so_far
    from b
  )
  select w.employee_id, w.work_date, w.shift_start, w.shift_end, w.effective_end,
         w.overtime_request_id, w.basis, w.allowance_min,
         w.start_id, w.end_id, w.orig_start, w.orig_end, w.start_at, w.end_at,
         w.corrected, w.forgotten, w.minutes, w.break_no, w.shift_breaks,
         w.shift_used_min, w.used_so_far,
         public.break_limit_min(w.allowance_min, w.shift_breaks),
         case when w.shift_used_min <= w.allowance_min then 'within'
              when w.shift_used_min > public.break_limit_min(w.allowance_min, w.shift_breaks) then 'over'
              else 'tolerance' end,
         (w.start_at >= w.effective_end - make_interval(mins => st.window_min)),
         (w.start_at < w.effective_end - make_interval(mins => st.window_min)
           and coalesce(w.end_at, case when not w.forgotten then now() end) > w.effective_end),
         st.window_min
  from w cross join st
  where w.work_date between p_from and p_to;
$$;

revoke all on function public.break_limit_min(integer, integer) from public, anon;
grant execute on function public.break_limit_min(integer, integer) to authenticated;
revoke all on function public.break_shift_for(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.break_pairs(timestamptz, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.break_compliance_rows(date, date, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. The monitor
-- ---------------------------------------------------------------------------
-- Looks at the last `p_days` working days (today included) and records what it finds.
-- An occurrence already recorded is only refreshed (`latest`) while it is open; one
-- that no longer holds (a correction, overtime approved) stays, marked
-- `still_applies: false`, for a supervisor to close. Run by pg_cron (no user) and by
-- whoever opens the dashboard.
create or replace function public.break_compliance_scan(p_days integer default 2)
returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  r        record;
  v_to     date := (now() at time zone 'Europe/London')::date;
  v_from   date;
  v_kind   text;
  v_key    text;
  v_keys   text[] := '{}';
  v_facts  jsonb;
  v_id     uuid;
  v_new    boolean;
  v_count  integer := 0;
begin
  if auth.uid() is not null and not (public.can_view_breaks(auth.uid()) or public.can_review_breaks(auth.uid())) then
    raise exception 'Not allowed to see clock & breaks' using errcode = '42501';
  end if;
  if p_days is null or p_days < 0 or p_days > 62 then
    raise exception 'Scan 0 to 62 days back' using errcode = '22023';
  end if;
  v_from := v_to - p_days;
  -- One scan at a time: two at once would both try to record the same occurrence.
  perform pg_advisory_xact_lock(hashtext('break_compliance_scan'));

  for r in select * from public.break_compliance_rows(v_from, v_to, null) loop
    foreach v_kind in array array['over_allowance', 'near_shift_end', 'beyond_shift_end'] loop
      continue when v_kind = 'over_allowance'
        and not (r.standing = 'over' and r.used_so_far > r.limit_min and r.used_so_far - r.minutes <= r.limit_min);
      continue when v_kind = 'near_shift_end' and not r.near_end;
      continue when v_kind = 'beyond_shift_end' and not r.beyond_end;

      v_key := r.employee_id::text || '|' || v_kind || '|' ||
               case when v_kind = 'over_allowance' then r.shift_start::text else r.start_id::text end;
      v_keys := v_keys || v_key;
      v_facts := jsonb_build_object(
        'shift_start', r.shift_start, 'shift_end', r.shift_end, 'effective_end', r.effective_end,
        'overtime', r.overtime_request_id is not null, 'basis', r.basis,
        'allowance_min', r.allowance_min, 'limit_min', r.limit_min,
        'used_min', r.shift_used_min, 'breaks', r.shift_breaks, 'standing', r.standing,
        'break_start', r.start_at, 'break_end', r.end_at, 'minutes', r.minutes, 'running', r.end_at is null and not r.forgotten,
        'original_break_start', r.orig_start, 'original_break_end', r.orig_end, 'corrected', r.corrected,
        'window_min', r.window_min,
        'minutes_over', case when v_kind = 'over_allowance' then r.shift_used_min - r.limit_min end,
        'minutes_past_end', case when r.end_at is not null and r.end_at > r.effective_end
                                 then floor(extract(epoch from (r.end_at - r.effective_end)) / 60)::integer end,
        'still_applies', true);

      v_id := null;
      insert into public.break_compliance_occurrences as o
        (dedupe_key, employee_id, kind, work_date, shift_start, shift_end, effective_end, overtime_request_id,
         break_start_id, break_end_id, original, latest)
      values (v_key, r.employee_id, v_kind, r.work_date, r.shift_start, r.shift_end, r.effective_end, r.overtime_request_id,
              r.start_id, r.end_id, v_facts, v_facts)
      on conflict (dedupe_key) do update
        set latest = excluded.latest, shift_end = excluded.shift_end, effective_end = excluded.effective_end,
            overtime_request_id = excluded.overtime_request_id, break_end_id = excluded.break_end_id, updated_at = now()
        where o.status = 'open' and o.latest is distinct from excluded.latest
      returning o.id, (o.xmax = 0) into v_id, v_new;

      if v_id is not null and v_new then
        v_count := v_count + 1;
        insert into public.break_compliance_audit (actor, action, occurrence_id, employee_id, to_status, details)
        values (auth.uid(), 'detected', v_id, r.employee_id, 'open', jsonb_build_object('kind', v_kind, 'facts', v_facts));
      end if;
    end loop;
  end loop;

  update public.break_compliance_occurrences o
     set latest = o.latest || jsonb_build_object('still_applies', false), updated_at = now()
   where o.status = 'open'
     and o.work_date between v_from and v_to
     and o.dedupe_key <> all (v_keys)
     and coalesce((o.latest ->> 'still_applies')::boolean, true);

  return v_count;
end;
$$;

revoke all on function public.break_compliance_scan(integer) from public, anon;
grant execute on function public.break_compliance_scan(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. The supervisor's decision, and a corrected registration
-- ---------------------------------------------------------------------------
-- Every decision needs a justification. A registration error may carry the corrected
-- break start and/or end: they are stored beside the original times, never over them.
-- A decision can be changed later (reopened, decided again): each one is in the audit.
create or replace function public.break_occurrence_decide(
  p_id uuid, p_status text, p_justification text,
  p_corrected_start timestamptz default null, p_corrected_end timestamptz default null)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_occ   public.break_compliance_occurrences%rowtype;
  v_just  text := btrim(coalesce(p_justification, ''));
  v_pair  record;
  v_start timestamptz;
  v_end   timestamptz;
begin
  if not public.can_review_breaks(auth.uid()) then
    raise exception 'Only an authorised supervisor can decide on break occurrences' using errcode = '42501';
  end if;
  if p_status not in ('open', 'approved_exception', 'registration_error', 'rejected') then
    raise exception 'Unknown decision: %', p_status using errcode = '22023';
  end if;
  if length(v_just) < 5 then
    raise exception 'A justification is required for every decision' using errcode = '22023';
  end if;
  if (p_corrected_start is not null or p_corrected_end is not null) and p_status <> 'registration_error' then
    raise exception 'Corrected times go with a registration error' using errcode = '22023';
  end if;

  select * into v_occ from public.break_compliance_occurrences where id = p_id for update;
  if v_occ.id is null then
    raise exception 'No such occurrence' using errcode = 'P0002';
  end if;
  if v_occ.status = p_status and p_corrected_start is null and p_corrected_end is null then
    raise exception 'It is already %', replace(p_status, '_', ' ') using errcode = 'P0001';
  end if;

  if p_corrected_start is not null or p_corrected_end is not null then
    select * into v_pair from public.break_pairs(
      (select t.punched_at from public.time_punches t where t.id = v_occ.break_start_id) - interval '1 minute',
      (select t.punched_at from public.time_punches t where t.id = v_occ.break_start_id) + interval '1 minute',
      v_occ.employee_id) bp
    where bp.start_id = v_occ.break_start_id;
    if v_pair.start_id is null then
      raise exception 'The break''s start punch is no longer there; it cannot be corrected' using errcode = 'P0002';
    end if;
    v_start := coalesce(p_corrected_start, v_pair.start_at);
    v_end   := coalesce(p_corrected_end, v_pair.end_at);
    if greatest(coalesce(p_corrected_start, '-infinity'), coalesce(p_corrected_end, '-infinity')) > now() + interval '5 minutes' then
      raise exception 'A corrected time cannot be in the future' using errcode = '22023';
    end if;
    if abs(extract(epoch from (v_start - v_pair.orig_start))) > 86400 then
      raise exception 'A corrected start must be within a day of the punch' using errcode = '22023';
    end if;
    if v_end is not null and (v_end <= v_start or v_end - v_start > interval '16 hours') then
      raise exception 'The corrected break must end after it starts, within 16 hours' using errcode = '22023';
    end if;

    if p_corrected_start is not null then
      insert into public.break_registration_corrections
        (occurrence_id, employee_id, break_start_id, field, original_value, corrected_value, justification)
      values (v_occ.id, v_occ.employee_id, v_occ.break_start_id, 'break_start', v_pair.orig_start, p_corrected_start, v_just);
      insert into public.break_compliance_audit (action, occurrence_id, employee_id, justification, details)
      values ('correction', v_occ.id, v_occ.employee_id, v_just, jsonb_build_object(
        'field', 'break_start', 'original_value', v_pair.orig_start,
        'previous_value', v_pair.start_at, 'corrected_value', p_corrected_start));
    end if;
    if p_corrected_end is not null then
      insert into public.break_registration_corrections
        (occurrence_id, employee_id, break_start_id, field, original_value, corrected_value, justification)
      values (v_occ.id, v_occ.employee_id, v_occ.break_start_id, 'break_end', v_pair.orig_end, p_corrected_end, v_just);
      insert into public.break_compliance_audit (action, occurrence_id, employee_id, justification, details)
      values ('correction', v_occ.id, v_occ.employee_id, v_just, jsonb_build_object(
        'field', 'break_end', 'original_value', v_pair.orig_end,
        'previous_value', v_pair.end_at, 'corrected_value', p_corrected_end));
    end if;
  end if;

  update public.break_compliance_occurrences
     set status = p_status, justification = v_just,
         decided_at = case when p_status = 'open' then null else now() end,
         decided_by = case when p_status = 'open' then null else auth.uid() end,
         updated_at = now()
   where id = v_occ.id;

  insert into public.break_compliance_audit (action, occurrence_id, employee_id, from_status, to_status, justification, details)
  values ('decision', v_occ.id, v_occ.employee_id, v_occ.status, p_status, v_just,
          jsonb_build_object('kind', v_occ.kind, 'work_date', v_occ.work_date,
                             'corrected_start', p_corrected_start, 'corrected_end', p_corrected_end));

  return jsonb_build_object('id', v_occ.id, 'status', p_status);
end;
$$;

revoke all on function public.break_occurrence_decide(uuid, text, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.break_occurrence_decide(uuid, text, text, timestamptz, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. What the screens read
-- ---------------------------------------------------------------------------
-- By employee: every break in the range with its shift, the shift's totals and the
-- occurrences still open for that shift.
create or replace function public.break_compliance_by_employee(p_from date, p_to date, p_employee uuid default null)
returns table (
  employee_id uuid, full_name text, department text, work_date date,
  shift_start timestamptz, shift_end timestamptz, effective_end timestamptz, overtime boolean, basis text,
  allowance_min integer, limit_min integer, shift_used_min integer, shift_breaks integer, standing text,
  start_id uuid, start_at timestamptz, end_at timestamptz, orig_start timestamptz, orig_end timestamptz,
  corrected boolean, forgotten boolean, minutes integer, near_end boolean, beyond_end boolean,
  open_alerts integer
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
  if not (public.can_view_breaks(auth.uid()) or public.can_review_breaks(auth.uid())) then
    raise exception 'Not allowed to see clock & breaks' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'Pick a range of up to 62 days' using errcode = '22023';
  end if;
  return query
  select r.employee_id, e.full_name, e.department, r.work_date,
         r.shift_start, r.shift_end, r.effective_end, r.overtime_request_id is not null, r.basis,
         r.allowance_min, r.limit_min, r.shift_used_min, r.shift_breaks, r.standing,
         r.start_id, r.start_at, r.end_at, r.orig_start, r.orig_end,
         r.corrected, r.forgotten, r.minutes, r.near_end, r.beyond_end,
         (select count(*)::integer from public.break_compliance_occurrences o
           where o.employee_id = r.employee_id and o.shift_start = r.shift_start and o.status = 'open')
  from public.break_compliance_rows(p_from, p_to, p_employee) r
  join public.employees e on e.id = r.employee_id
  order by e.full_name, r.shift_start desc, r.start_at;
end;
$$;

revoke all on function public.break_compliance_by_employee(date, date, uuid) from public, anon;
grant execute on function public.break_compliance_by_employee(date, date, uuid) to authenticated;

-- The occurrences, with who decided and whether the person is a recurring pattern
-- (open or rejected occurrences in the last `recurring_period_days`, at least
-- `recurring_threshold`). p_status 'recurring' lists only those people's occurrences.
create or replace function public.break_compliance_list(
  p_from date, p_to date, p_status text default null, p_employee uuid default null)
returns table (
  id uuid, employee_id uuid, full_name text, department text, kind text, status text, work_date date,
  shift_start timestamptz, shift_end timestamptz, effective_end timestamptz, overtime boolean,
  original jsonb, latest jsonb, justification text, detected_at timestamptz, decided_at timestamptz,
  decided_by_name text, corrections integer, recent_count integer, recurring boolean
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
declare
  v_set record;
begin
  if not (public.can_view_breaks(auth.uid()) or public.can_review_breaks(auth.uid())) then
    raise exception 'Not allowed to see clock & breaks' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Pick a range of up to a year' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('open', 'approved_exception', 'registration_error', 'rejected', 'recurring') then
    raise exception 'Unknown status: %', p_status using errcode = '22023';
  end if;
  select coalesce(s.recurring_threshold, 3) as threshold, coalesce(s.recurring_period_days, 30) as period
    into v_set from public.punch_settings s where s.id;
  return query
  with recent as (
    select o.employee_id, count(*)::integer as n
    from public.break_compliance_occurrences o
    where o.status in ('open', 'rejected')
      and o.work_date > (now() at time zone 'Europe/London')::date - coalesce(v_set.period, 30)
    group by o.employee_id
  )
  select o.id, o.employee_id, e.full_name, e.department, o.kind, o.status, o.work_date,
         o.shift_start, o.shift_end, o.effective_end, o.overtime_request_id is not null,
         o.original, o.latest, o.justification, o.detected_at, o.decided_at,
         p.name,
         (select count(*)::integer from public.break_registration_corrections c where c.occurrence_id = o.id),
         coalesce(rc.n, 0),
         coalesce(rc.n, 0) >= coalesce(v_set.threshold, 3)
  from public.break_compliance_occurrences o
  join public.employees e on e.id = o.employee_id
  left join public.profiles p on p.id = o.decided_by
  left join recent rc on rc.employee_id = o.employee_id
  where o.work_date between p_from and p_to
    and (p_employee is null or o.employee_id = p_employee)
    and (p_status is null
         or (p_status = 'recurring' and coalesce(rc.n, 0) >= coalesce(v_set.threshold, 3) and o.status in ('open', 'rejected'))
         or o.status = p_status)
  order by o.work_date desc, o.detected_at desc;
end;
$$;

revoke all on function public.break_compliance_list(date, date, text, uuid) from public, anon;
grant execute on function public.break_compliance_list(date, date, text, uuid) to authenticated;

-- The audit trail: of one occurrence, of one person, or everything (newest first).
create or replace function public.break_compliance_history(
  p_occurrence uuid default null, p_employee uuid default null, p_limit integer default 200)
returns table (
  id uuid, at timestamptz, action text, actor_name text, occurrence_id uuid, employee_id uuid,
  full_name text, from_status text, to_status text, justification text, details jsonb
)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
  if not (public.can_view_breaks(auth.uid()) or public.can_review_breaks(auth.uid())) then
    raise exception 'Not allowed to see clock & breaks' using errcode = '42501';
  end if;
  return query
  select a.id, a.at, a.action, coalesce(p.name, case when a.actor is null then 'System' end),
         a.occurrence_id, a.employee_id, e.full_name, a.from_status, a.to_status, a.justification, a.details
  from public.break_compliance_audit a
  left join public.profiles p on p.id = a.actor
  left join public.employees e on e.id = a.employee_id
  where (p_occurrence is null or a.occurrence_id = p_occurrence)
    and (p_employee is null or a.employee_id = p_employee)
  order by a.at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end;
$$;

revoke all on function public.break_compliance_history(uuid, uuid, integer) from public, anon;
grant execute on function public.break_compliance_history(uuid, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Every 5 minutes, the monitor looks at today and the two days before
-- ---------------------------------------------------------------------------
-- cron.schedule with a name replaces a job of the same name, so a second paste is safe.
select cron.schedule('break-compliance-scan', '*/5 * * * *', $cron$ select public.break_compliance_scan(2); $cron$);

notify pgrst, 'reload schema';
