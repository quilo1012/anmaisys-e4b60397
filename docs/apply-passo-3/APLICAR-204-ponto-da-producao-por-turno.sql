-- BLOCO 204: choose which Production shifts clock in and out at the kiosk. 02/01/2027.
-- Paste into the SQL Editor of the AN Maintenance project (apblxaaktftinstoidvp) in the Supabase dashboard, after BLOCO 203.
-- Same SQL as supabase/migrations/20270102090000_production_clock_by_shift.sql. Safe to run twice.

-- Which Production shifts clock in and out at the kiosk (BLOCO 204), 02/01/2027.
--
-- Owner, 02/01/2027: choose by shift, e.g. only Production Weekend. BLOCO 203's switch was
-- all of Production or nobody.
--
-- 1. punch_settings.production_clock_shifts: the chosen shifts (employees.shift_group: Day,
--    Night, Weekend). Null, the default, is every shift, as BLOCO 203. Never an empty list:
--    "nobody" is the switch itself, off.
-- 2. production_clock_for(employee): switch on, active, Production, and in a chosen shift.
--    Read at each punch, so moving somebody to another shift counts at once.
-- 3. The places that asked "is it Production" now ask it: clocking at the kiosk, the
--    Communication Hub status, the break overrun reminder, and the board's "no clock in",
--    which was shown even for people who are not meant to clock in here.
--
-- Breaks are not touched: everybody keeps starting and ending them at the kiosk. Nothing is
-- switched on by this block, and no punch, board row or TimeMoto record is written.

alter table public.punch_settings add column if not exists production_clock_shifts text[];
alter table public.punch_settings drop constraint if exists punch_settings_clock_shifts_not_empty;
alter table public.punch_settings add constraint punch_settings_clock_shifts_not_empty
  check (production_clock_shifts is null or cardinality(production_clock_shifts) > 0);

create or replace function public.production_clock_for(p_employee uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.employees e cross join public.punch_settings s
    where s.id and s.production_clock_at_kiosk
      and e.id = p_employee and e.active
      and lower(btrim(coalesce(e.department, ''))) = 'production'
      and (s.production_clock_shifts is null
           or lower(btrim(coalesce(e.shift_group, ''))) in (select lower(btrim(x)) from unnest(s.production_clock_shifts) x)));
$$;
revoke all on function public.production_clock_for(uuid) from public, anon, authenticated;

create or replace function public.clocks_at_kiosk(p_employee uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce((select s.clock_punches_enabled from public.punch_settings s where s.id), false)
      or public.production_clock_for(p_employee);
$$;
revoke all on function public.clocks_at_kiosk(uuid) from public, anon, authenticated;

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
  -- BLOCO 204: only the shifts chosen in Settings; for anybody else, no opinion.
  if v_emp is null or not public.production_clock_for(v_emp) then return null; end if;
  return (select st.state from public.punch_state(v_emp) st);
end;
$$;
revoke all on function public.communication_clock_state(uuid) from public, anon, authenticated;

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
        and public.production_clock_for(e.id) -- BLOCO 204: the chosen shifts only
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
                and public.production_clock_for(ws.id) -- BLOCO 204: only who is meant to clock here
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
