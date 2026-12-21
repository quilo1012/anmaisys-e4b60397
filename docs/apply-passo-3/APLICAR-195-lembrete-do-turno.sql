-- BLOCO 195 — Lembrete do turno na véspera (sino + push), para os logins de funcionário.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do pg_cron, de notifications.kind e do trigger notification_push.

-- ================================================================
-- BLOCO 195
-- 20261221230000_shift_reminder_the_day_before.sql
-- ================================================================
-- Shift reminder the day before (BLOCO 195), 21/12/2026.
--
-- Owner's request: every employee login gets one notification (bell row + push, through
-- the existing `notification_push` trigger) the evening before a day they work:
-- "Your shift tomorrow — Tue 22/12: Day, 06:00–18:00, Line 3".
--
-- Who works tomorrow is read the way My Attendance reads it, from what is already on
-- record, and nothing is written to any of it:
--   * a board row for the day (`daily_allocations`) decides: assigned, overtime,
--     training or another department is a working day; holiday, sick or unpaid is not;
--   * with no board row, the rota (`shift_patterns.days`, 0 = Sunday) decides, unless the
--     day is marked off (`employee_attendance` holiday/sick/unpaid/absent) or covered by
--     approved leave;
--   * overtime a supervisor accepted them for is a working day too, at the ask's hours.
-- Hours: the overtime ask's when the day is overtime, otherwise the rota's. Where: the
-- board column, when the day has one.
--
-- Only `employee` logins are reminded: the portal is theirs. Each person is reminded once
-- per day (`shift_reminders_sent`), so a second run or a second paste sends nothing more.
-- The job runs at 17:00 UTC (17:00 in winter, 18:00 in summer, London).

create table if not exists public.shift_reminders_sent (
  employee_id uuid not null references public.employees(id) on delete cascade,
  on_date     date not null,
  sent_at     timestamptz not null default now(),
  primary key (employee_id, on_date)
);
alter table public.shift_reminders_sent enable row level security;
-- No policy: only the job reads or writes it.
revoke all on public.shift_reminders_sent from anon, authenticated;

create or replace function public.shift_reminders_due(p_now timestamptz default now())
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_day date := (p_now at time zone 'Europe/London')::date + 1;
  v_n integer;
begin
  with people as (
    select e.id as emp, e.user_id, e.shift_pattern_id
      from public.employees e
     where e.active and e.user_id is not null
       and exists (select 1 from public.user_roles ur where ur.user_id = e.user_id and ur.role = 'employee'::app_role)
  ),
  board as (
    select distinct on (b.employee_id) b.employee_id, b.shift, b.status, h.name as area
      from public.daily_allocations b
      left join public.headcount_areas h on h.id = b.area_id
     where b.on_date = v_day
     order by b.employee_id, (b.status in ('assigned', 'overtime', 'training', 'other_department')) desc, b.shift
  ),
  ot as (
    select r.employee_id, min(q.starts_at) as starts_at, max(q.ends_at) as ends_at
      from public.overtime_responses r
      join public.overtime_requests q on q.id = r.request_id
      left join public.overtime_outcomes o on o.response_id = r.id
     where r.decision = 'accepted' and q.status <> 'cancelled' and q.on_date = v_day
       and (o.outcome is null or o.outcome not in ('no_show', 'called_sick', 'cancelled_in_time', 'cancelled_late'))
     group by r.employee_id
  ),
  working as (
    select p.emp, p.user_id,
           coalesce(b.shift, case when sp.starts_at >= time '12:00' then 'NIGHT' else 'DAY' end) as shift,
           case when ot.employee_id is not null and (b.status = 'overtime' or b.employee_id is null and not coalesce(extract(dow from v_day)::int = any (sp.days), false))
                then ot.starts_at else sp.starts_at end as starts_at,
           case when ot.employee_id is not null and (b.status = 'overtime' or b.employee_id is null and not coalesce(extract(dow from v_day)::int = any (sp.days), false))
                then ot.ends_at else sp.ends_at end as ends_at,
           b.area,
           (b.status = 'overtime' or (ot.employee_id is not null and b.employee_id is null
             and not coalesce(extract(dow from v_day)::int = any (sp.days), false))) as is_overtime
      from people p
      left join public.shift_patterns sp on sp.id = p.shift_pattern_id
      left join board b on b.employee_id = p.emp
      left join ot on ot.employee_id = p.emp
     where
       case
         when b.employee_id is not null then b.status in ('assigned', 'overtime', 'training', 'other_department')
         else (
           ot.employee_id is not null
           or (coalesce(extract(dow from v_day)::int = any (sp.days), false)
               and not exists (select 1 from public.employee_attendance a
                                where a.employee_id = p.emp and a.on_date = v_day
                                  and a.status in ('holiday', 'sick', 'unpaid', 'absent'))
               and not exists (select 1 from public.leave_requests lr
                                where lr.employee_id = p.emp and lr.status = 'approved'
                                  and v_day between lr.start_date and lr.end_date))
         )
       end
  ),
  claimed as (
    insert into public.shift_reminders_sent (employee_id, on_date)
    select w.emp, v_day from working w
    on conflict (employee_id, on_date) do nothing
    returning employee_id
  )
  insert into public.notifications (user_id, kind, title, body, priority, action_url)
  select w.user_id, 'shift_reminder',
         'Your shift tomorrow',
         left(to_char(v_day, 'Dy DD/MM') || ': '
              || case when w.is_overtime then 'Overtime, ' else '' end
              || initcap(lower(w.shift))
              || case when w.starts_at is not null and w.ends_at is not null
                      then ', ' || to_char(w.starts_at, 'HH24:MI') || '–' || to_char(w.ends_at, 'HH24:MI') else '' end
              || coalesce(', ' || w.area, ''), 200),
         'medium', '/dashboard/my-attendance'
    from working w
    join claimed c on c.employee_id = w.emp;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.shift_reminders_due(timestamptz) from public, anon, authenticated;

-- cron.schedule with a name replaces the job of that name: a second paste adds nothing.
select cron.schedule('shift-reminders', '0 17 * * *', 'select public.shift_reminders_due();');

notify pgrst, 'reload schema';
