-- BLOCO 203: Production clocks in and out at the kiosk; the Communication Hub follows it; break overrun reminders; the Production board. 31/12/2026.
-- Paste into the SQL Editor of the AN Maintenance project (apblxaaktftinstoidvp) in the Supabase dashboard.
-- Same SQL as supabase/migrations/20261231120000_production_clocks_at_the_kiosk.sql. Safe to run twice.

-- Production clocks in and out at the kiosk, and the Communication Hub follows it (BLOCO 203), 31/12/2026.
--
-- Owner, 31/12/2026: Production employees clock in and clock out at the kiosk with their own
-- code (the FOB, or the TimeMoto user ID of someone with no FOB yet, as BLOCO 188), whether
-- or not the TimeMoto backup is on; their Communication Hub status follows the clock; a break
-- that runs past its limit alerts the break supervisors (not the employee: nothing about
-- breaks is shown to employees yet); and the office sees every Production person on one board.
-- Nobody else changes: every other department still has clock in / clock out at the kiosk
-- only while the TimeMoto backup is on, and its Hub status is worked out as before.
--
-- "Production" is employees.department, read at the moment of each punch, status read or
-- reminder, so moving somebody in or out of Production takes effect at once.
--
-- 1. punch_settings.production_clock_at_kiosk (default on): the office's switch for all of this.
-- 2. clocks_at_kiosk(employee): may this person clock in / out at the kiosk right now?
--    The clock switch trigger and kiosk_whois ('clock_here') both ask it.
-- 3. communication_clock_state(user): 'in', 'break' or 'off' for a Production login, from
--    punch_state; null for everybody else (no opinion: the old rules apply).
--    communication_presence_for and communication_my_availability put it after approved
--    holiday leave and before the app-connection rule, because nobody carries a phone on the
--    production floor:
--      approved holiday today, or preference On Holiday  -> on_holiday (holiday always wins)
--      clocked in   -> online (Busy and Do Not Disturb are the person's own word and stay)
--      on a break   -> away
--      clocked out  -> offline
--    A punch bumps communication_presence_changes, so open Hubs hear it straight away.
--    BLOCO 111's rota rules (communication_work_state) are NOT applied by this block: they were
--    never applied in production, and turning them on would change every department.
-- 4. break_overrun_reminders + break_overrun_remind(): a Production break past
--    break_limit_min (allowance + 5 min per break, as the tracker) sends the break supervisors
--    one notification for that break, and the row is kept as the record. Run by
--    break_compliance_run as its own step every 5 minutes.
-- 5. production_attendance_today(): the board. What the kiosk recorded, the person's code, the
--    word Holiday for approved holiday leave (never the leave record) and what is missing.
--    Read only; it never writes a punch, the board or TimeMoto.
--
-- Never writes the board (daily_allocations) or TimeMoto (attendance_days): the board is only
-- read to say who was due in and has no clock-in, and nothing is corrected from it.

-- ── 1. The switch ──────────────────────────────────────────────────────────────────────
alter table public.punch_settings
  add column if not exists production_clock_at_kiosk boolean not null default true;

-- ── 2. Who clocks at the kiosk ─────────────────────────────────────────────────────────
create or replace function public.is_production_employee(p_employee uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.employees e
                 where e.id = p_employee and e.active and lower(btrim(coalesce(e.department, ''))) = 'production');
$$;
revoke all on function public.is_production_employee(uuid) from public, anon, authenticated;

create or replace function public.clocks_at_kiosk(p_employee uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce((select s.clock_punches_enabled from public.punch_settings s where s.id), false)
      or (coalesce((select s.production_clock_at_kiosk from public.punch_settings s where s.id), false)
          and public.is_production_employee(p_employee));
$$;
revoke all on function public.clocks_at_kiosk(uuid) from public, anon, authenticated;

create or replace function public.time_punches_clock_switch()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.kind in ('clock_in', 'clock_out') and new.source = 'kiosk'
     and not public.clocks_at_kiosk(new.employee_id) then
    raise exception 'Clock in and clock out are switched off for now. Breaks work as usual.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.kiosk_whois(p_fob text)
returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare
  v_emp record;
  v_state record;
  v_allow record;
begin
  if not public.can_punch_kiosk(auth.uid()) then
    raise exception 'This login cannot use the break kiosk' using errcode = '42501';
  end if;
  -- BLOCO 188: the FOB, or the TimeMoto ID of someone with no FOB yet.
  select k.id, k.full_name into v_emp from public.kiosk_person(p_fob) k;
  if v_emp.id is null then return null; end if;
  select * into v_state from public.punch_state(v_emp.id);
  select * into v_allow from public.break_allowance(v_emp.id);
  return jsonb_build_object(
    'employee_id', v_emp.id, 'full_name', v_emp.full_name,
    'state', v_state.state, 'since', v_state.since,
    'allowance_min', v_allow.allowance_min,
    'used_min', public.break_used_minutes(v_emp.id, v_allow.shift_start),
    'breaks', public.break_count(v_emp.id, v_allow.shift_start),
    -- BLOCO 203: may this person clock in / out here (Production, or the TimeMoto backup on).
    'clock_here', public.clocks_at_kiosk(v_emp.id));
end;
$$;

-- ── 3. The Communication Hub follows the clock, for Production ─────────────────────────
create or replace function public.communication_clock_state(p_target uuid)
returns text language plpgsql stable security definer set search_path = public
as $$
declare
  v_emp uuid;
begin
  if not coalesce((select s.production_clock_at_kiosk from public.punch_settings s where s.id), false) then
    return null;
  end if;
  select e.id into v_emp from public.employees e
   where e.user_id = p_target and e.active and lower(btrim(coalesce(e.department, ''))) = 'production'
   order by e.created_at limit 1;
  if v_emp is null then return null; end if;
  return (select st.state from public.punch_state(v_emp) st);
end;
$$;
revoke all on function public.communication_clock_state(uuid) from public, anon, authenticated;

create or replace function public.communication_presence_for(p_user_ids uuid[])
returns table (user_id uuid, status text)
language plpgsql stable security definer set search_path = public
as $$
begin
  perform public.communication_presence_actor();
  if p_user_ids is null or cardinality(p_user_ids) > 300 then
    raise exception 'Request up to 300 people' using errcode = '22023';
  end if;
  return query
    select p.id,
      case when public.communication_has_approved_holiday(p.id) or a.preference = 'on_holiday' then 'on_holiday'
           -- BLOCO 203: Production follows the kiosk clock, app open or not.
           when c.state = 'in' then case when a.preference in ('busy', 'do_not_disturb') then a.preference else 'online' end
           when c.state = 'break' then 'away'
           when c.state = 'off' then 'offline'
           when a.preference = 'offline' then 'offline'
           when not exists (select 1 from public.communication_connection_leases l
             where l.user_id = p.id and l.expires_at > statement_timestamp()) then 'offline'
           else coalesce(a.preference, 'online') end
    from public.profiles p
    left join public.communication_availability a on a.user_id = p.id
    cross join lateral (select public.communication_clock_state(p.id) as state) c
    where p.id = any(p_user_ids) and public.communication_can_view_presence(p.id);
end;
$$;

-- The return type gains the automatic state (the screen already reads it as optional).
drop function if exists public.communication_my_availability();
create function public.communication_my_availability()
returns table (preference text, approved_holiday boolean, automatic_status text, automatic_reason text)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_me    uuid := public.communication_presence_actor();
  v_pref  text := coalesce((select a.preference from public.communication_availability a where a.user_id = v_me), 'online');
  v_hol   boolean := public.communication_has_approved_holiday(v_me);
  v_clock text := public.communication_clock_state(v_me);
begin
  return query select v_pref, v_hol,
    case when v_hol then 'on_holiday'
         when v_pref = 'on_holiday' then null
         when v_clock = 'in' and v_pref not in ('online', 'busy', 'do_not_disturb') then 'online'
         when v_clock = 'break' and v_pref <> 'away' then 'away'
         when v_clock = 'off' and v_pref <> 'offline' then 'offline' end,
    case when v_hol then 'holiday'
         when v_pref = 'on_holiday' then null
         when v_clock = 'in' and v_pref not in ('online', 'busy', 'do_not_disturb') then 'clocked_in'
         when v_clock = 'break' and v_pref <> 'away' then 'on_break'
         when v_clock = 'off' and v_pref <> 'offline' then 'clocked_out' end;
end;
$$;
revoke all on function public.communication_my_availability() from public, anon;
grant execute on function public.communication_my_availability() to authenticated;

-- A punch moves the person's presence revision, so every open Hub re-reads them now.
create or replace function public.time_punches_tell_presence()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_user uuid;
begin
  select e.user_id into v_user from public.employees e
   where e.id = new.employee_id and e.user_id is not null and lower(btrim(coalesce(e.department, ''))) = 'production';
  if v_user is not null then
    insert into public.communication_presence_changes (user_id, revision) values (v_user, gen_random_uuid())
    on conflict (user_id) do update set revision = excluded.revision;
  end if;
  return null;
exception when others then
  -- Presence is a convenience: it never stands in the way of a punch.
  return null;
end;
$$;
revoke all on function public.time_punches_tell_presence() from public, anon, authenticated;
drop trigger if exists time_punches_tell_presence on public.time_punches;
create trigger time_punches_tell_presence after insert on public.time_punches
  for each row execute function public.time_punches_tell_presence();

-- ── 4. Not back from a break: the supervisors hear it once ─────────────────────────────
create table if not exists public.break_overrun_reminders (
  break_start_id uuid primary key,
  employee_id    uuid not null references public.employees(id) on delete cascade,
  break_started  timestamptz not null,
  used_min       integer not null,
  limit_min      integer not null,
  sent_at        timestamptz not null default now(),
  recipients     integer not null default 0
);
create index if not exists break_overrun_reminders_employee on public.break_overrun_reminders (employee_id, sent_at desc);
alter table public.break_overrun_reminders enable row level security;
drop policy if exists break_overrun_reminders_read on public.break_overrun_reminders;
create policy break_overrun_reminders_read on public.break_overrun_reminders
  for select to authenticated using (public.can_view_breaks(auth.uid()) or public.can_review_breaks(auth.uid()));
revoke all on public.break_overrun_reminders from anon;
revoke insert, update, delete, truncate on public.break_overrun_reminders from authenticated;
grant select on public.break_overrun_reminders to authenticated;

alter table public.break_compliance_runs add column if not exists reminders integer;

create or replace function public.break_overrun_remind()
returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  r        record;
  v_n      integer;
  v_people integer := 0;
begin
  if auth.uid() is not null then
    raise exception 'Reminders are sent by the server only' using errcode = '42501';
  end if;
  if not coalesce((select s.production_clock_at_kiosk from public.punch_settings s where s.id), false) then
    return 0;
  end if;

  for r in
    with on_break as (
      select e.id, e.full_name, st.since
      from public.employees e
      cross join lateral public.punch_state(e.id) st
      where e.active and lower(btrim(coalesce(e.department, ''))) = 'production'
        and st.state = 'break'
    )
    select b.id as employee_id, b.full_name, b.since,
           (select p.id from public.time_punches p
             where p.employee_id = b.id and p.kind = 'break_start' and p.punched_at = b.since
             order by p.id desc limit 1) as start_id,
           public.break_used_minutes(b.id, a.shift_start) as used_min,
           public.break_limit_min(a.allowance_min, public.break_count(b.id, a.shift_start)) as limit_min
    from on_break b
    cross join lateral public.break_allowance(b.id) a
  loop
    continue when r.start_id is null or r.used_min <= r.limit_min;
    continue when exists (select 1 from public.break_overrun_reminders x where x.break_start_id = r.start_id);

    insert into public.notifications (user_id, title, body, priority, action_url, kind)
    select ur.user_id,
           format('Not back from break: %s', r.full_name),
           format('%s started a break at %s and has not clocked back in. %s min of break used this shift; the limit is %s min.',
                  r.full_name, to_char(r.since at time zone 'Europe/London', 'HH24:MI'), r.used_min, r.limit_min),
           'high',
           '/dashboard/breaks?tab=production',
           'break_overrun'
    from (select distinct u.user_id from public.user_roles u where public.can_review_breaks(u.user_id)) ur;
    get diagnostics v_n = row_count;

    insert into public.break_overrun_reminders (break_start_id, employee_id, break_started, used_min, limit_min, recipients)
    values (r.start_id, r.employee_id, r.since, r.used_min, r.limit_min, v_n)
    on conflict (break_start_id) do nothing;
    v_people := v_people + 1;
  end loop;
  return v_people;
end;
$$;
revoke all on function public.break_overrun_remind() from public, anon, authenticated;

create or replace function public.break_compliance_run()
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_run    bigint;
  v_found  integer;
  v_auto   integer;
  v_sent   integer;
  v_remind integer;
  v_errors jsonb := '[]'::jsonb;
begin
  if auth.uid() is not null then
    raise exception 'The compliance run is the server''s' using errcode = '42501';
  end if;

  -- One run at a time. The lock is held to the end of this transaction.
  if not pg_try_advisory_xact_lock(hashtext('break_compliance_run')) then
    insert into public.break_compliance_runs (finished_at, skipped) values (now(), true);
    return jsonb_build_object('skipped', true);
  end if;

  insert into public.break_compliance_runs default values returning id into v_run;

  -- Each step on its own: a failure is written down and the next step still runs.
  begin
    v_found := public.break_compliance_scan(2);
  exception when others then
    v_errors := v_errors || jsonb_build_object('step', 'scan', 'error', sqlerrm);
  end;
  begin
    v_auto := public.break_compliance_auto_review();
  exception when others then
    v_errors := v_errors || jsonb_build_object('step', 'auto_review', 'error', sqlerrm);
  end;
  begin
    v_sent := public.break_compliance_alert();
  exception when others then
    v_errors := v_errors || jsonb_build_object('step', 'alert', 'error', sqlerrm);
  end;
  -- BLOCO 203: a Production break past its limit, while it is still going on.
  begin
    v_remind := public.break_overrun_remind();
  exception when others then
    v_errors := v_errors || jsonb_build_object('step', 'overrun_reminder', 'error', sqlerrm);
  end;

  update public.break_compliance_runs
     set finished_at = now(), found = v_found, auto_approved = v_auto, alerts = v_sent, reminders = v_remind, errors = v_errors
   where id = v_run;

  -- The log's own housekeeping: a month of runs is plenty to see a pattern.
  delete from public.break_compliance_runs where started_at < now() - interval '30 days';

  return jsonb_build_object('found', v_found, 'auto_approved', v_auto, 'alerts', v_sent, 'reminders', v_remind, 'errors', v_errors);
end;
$$;
revoke all on function public.break_compliance_run() from public, anon, authenticated;

-- ── 5. The Production board ────────────────────────────────────────────────────────────
-- One row per active Production employee. The current shift is the last 16 hours, as the
-- kiosk's own punch_state. "missing" is what the office has to act on:
--   no_code      neither a live FOB nor a TimeMoto user ID: cannot use the kiosk at all
--   no_clock_in  on the board for this shift, the shift started over 15 minutes ago, not
--                clocked in, not on holiday
--   no_clock_out clocked in over 13 hours ago and still not clocked out
create or replace function public.production_attendance_today()
returns table (
  employee_id uuid, full_name text, department text, code text, code_kind text,
  state text, since timestamptz, clock_in_at timestamptz, clock_out_at timestamptz,
  breaks jsonb, break_min integer, worked_min integer,
  on_holiday boolean, due_today boolean, shift_start timestamptz, shift_end timestamptz,
  missing text, reminder_at timestamptz
)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Europe/London')::date;
begin
  if not public.can_view_breaks(auth.uid()) then
    raise exception 'Not allowed to see clock & breaks' using errcode = '42501';
  end if;
  return query
  with ppl as (
    select e.id, e.full_name, e.department,
           (select f.fob_number from public.employee_fobs f where f.employee_id = e.id and f.active order by f.created_at desc limit 1) as fob,
           nullif(btrim(e.timemoto_user_id), '') as tm
    from public.employees e
    where e.active and lower(btrim(coalesce(e.department, ''))) = 'production'
  ), win as (
    select p.*, st.state as st, st.since as st_since,
           (select max(t.punched_at) from public.time_punches t
             where t.employee_id = p.id and t.kind = 'clock_in' and t.punched_at > now() - interval '16 hours') as cin
    from ppl p cross join lateral public.punch_state(p.id) st
  ), withshift as (
    select w.*, sh.shift_start as s_start, sh.effective_end as s_end, sh.work_date as s_day, sh.basis as s_basis,
           (select min(t.punched_at) from public.time_punches t
             where t.employee_id = w.id and t.kind = 'clock_out'
               and t.punched_at > coalesce(w.cin, now() - interval '16 hours')) as cout,
           (exists (select 1 from public.leave_requests r
                     where r.employee_id = w.id and r.kind = 'holiday' and r.status = 'approved'
                       and v_today between r.start_date and r.end_date)
            or exists (select 1 from public.employee_attendance a
                        where a.employee_id = w.id and a.on_date = v_today and a.status = 'holiday')) as hol
    from win w cross join lateral public.break_shift_for(w.id, now()) sh
  ), br as (
    select ws.id,
           coalesce(jsonb_agg(jsonb_build_object('start', b.s, 'end', b.e) order by b.s) filter (where b.s is not null), '[]'::jsonb) as list,
           coalesce(sum(extract(epoch from (coalesce(b.e, now()) - b.s)) / 60) filter (where b.s is not null), 0)::integer as mins
    from withshift ws
    left join lateral (
      select s.punched_at as s,
             (select min(x.punched_at) from public.time_punches x
               where x.employee_id = ws.id and x.kind = 'break_end' and x.punched_at > s.punched_at) as e
      from public.time_punches s
      where s.employee_id = ws.id and s.kind = 'break_start'
        and s.punched_at >= coalesce(ws.cin, now() - interval '16 hours')
        and (ws.cout is null or s.punched_at < ws.cout)
    ) b on true
    group by ws.id
  )
  select ws.id, ws.full_name, ws.department,
         coalesce(ws.fob, ws.tm),
         case when ws.fob is not null then 'fob' when ws.tm is not null then 'timemoto' end,
         case when ws.st in ('in', 'break') then ws.st when ws.hol then 'holiday' else 'off' end,
         ws.st_since, ws.cin, ws.cout, br.list, br.mins,
         case when ws.cin is null then null
              else greatest(0, (extract(epoch from (coalesce(ws.cout, now()) - ws.cin)) / 60)::integer - br.mins) end,
         ws.hol,
         exists (select 1 from public.daily_allocations d
                  where d.employee_id = ws.id and d.on_date = ws.s_day and d.status in ('assigned', 'overtime')),
         ws.s_start, ws.s_end,
         case
           when ws.fob is null and ws.tm is null then 'no_code'
           when ws.cin is not null and ws.cout is null and ws.cin < now() - interval '13 hours' then 'no_clock_out'
           when not ws.hol and ws.st = 'off' and ws.cin is null
                and ws.s_start + interval '15 minutes' <= now() and now() < ws.s_end
                and exists (select 1 from public.daily_allocations d
                             where d.employee_id = ws.id and d.on_date = ws.s_day and d.status in ('assigned', 'overtime'))
             then 'no_clock_in'
         end,
         (select max(x.sent_at) from public.break_overrun_reminders x
           where x.employee_id = ws.id and x.break_started = ws.st_since and ws.st = 'break')
  from withshift ws join br on br.id = ws.id
  order by ws.full_name;
end;
$$;
revoke all on function public.production_attendance_today() from public, anon;
grant execute on function public.production_attendance_today() to authenticated;

notify pgrst, 'reload schema';
