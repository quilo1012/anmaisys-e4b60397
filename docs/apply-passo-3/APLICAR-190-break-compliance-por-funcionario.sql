-- BLOCO 190 — Break compliance por funcionário (aba By employee em Clock & breaks).
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do 174 e do 175 (breaks_report, can_view_breaks, can_manage_breaks).

-- ================================================================
-- BLOCO 190
-- 20261220210000_break_compliance_by_employee.sql
-- ================================================================
-- Break compliance by employee (BLOCO 190), 20/12/2026.
--
-- The Clock & breaks screen gets a "By employee" tab that checks every break against
-- the person's shift: a break started after the shift ended (shift ends 18:00, break at
-- 18:27 -> "Outside shift, +27 min"), before it started, running past its end, or in
-- its last minutes, and a shift whose breaks went past the allowance.
--
-- Owner's rules:
--   * Nothing is blocked. The kiosk keeps taking every pass; the occurrence is recorded
--     and shown with its reason.
--   * A supervisor reviews an occurrence: Approved exception, Registration error or
--     Rejected, always with a justification. An approved one leaves red but stays in the
--     employee's history, so a recurring pattern is still visible.
--   * Overtime the person was booked for (an accepted yes, not cancelled, not a no-show
--     or sick call) extends the shift, so a break inside booked overtime is not flagged.
--
-- 1. `punch_settings` gains the "near shift end" window and the recurring-pattern
--    threshold (3 occurrences in 30 days by default).
-- 2. `breaks_shift_windows`: the shift each person had on each working day with a
--    break, from their rota (`shift_patterns`) and any booked overtime. Read-only; it
--    writes neither the board nor the rota. The working day is the one `breaks_report`
--    uses (London time minus 6 hours).
-- 3. `break_occurrence_reviews`: append-only. A review is never rewritten: a second
--    review of the same occurrence is a new row, and the newest one counts, so who
--    changed their mind and when stays answerable. Written only through
--    `breaks_review_occurrence` (breaks.manage); read through
--    `breaks_occurrence_reviews` (breaks.view), which adds the reviewer's name.
--
-- The flags themselves are worked out on the screen (`src/lib/breakCompliance.ts`), from
-- `breaks_report` and these windows, with the same allowance rule as every other break
-- screen (`breakRule.ts`).

-- ---------------------------------------------------------------------------
-- 1. Settings
-- ---------------------------------------------------------------------------
alter table public.punch_settings
  add column if not exists near_shift_end_min integer not null default 10
    check (near_shift_end_min between 0 and 120),
  add column if not exists recurring_count integer not null default 3
    check (recurring_count between 1 and 50),
  add column if not exists recurring_days integer not null default 30
    check (recurring_days between 1 and 62);

-- ---------------------------------------------------------------------------
-- 2. The shift each break belongs to
-- ---------------------------------------------------------------------------
create or replace function public.breaks_shift_windows(p_from date, p_to date, p_employee uuid default null)
returns table (
  employee_id uuid, work_date date,
  rota_start timestamptz, rota_end timestamptz,
  overtime_start timestamptz, overtime_end timestamptz
)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.can_view_breaks(auth.uid()) then
    raise exception 'Not allowed to see clock & breaks' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'Pick a range of up to 62 days' using errcode = '22023';
  end if;
  return query
  with days as (
    select distinct t.employee_id as emp,
           ((t.punched_at at time zone 'Europe/London') - interval '6 hours')::date as wd
    from public.time_punches t
    where t.kind = 'break_start'
      and t.punched_at >= ((p_from::timestamp + interval '6 hours') at time zone 'Europe/London')
      and t.punched_at <  (((p_to + 1)::timestamp + interval '6 hours') at time zone 'Europe/London')
      and (p_employee is null or t.employee_id = p_employee)
  )
  select
    d.emp, d.wd,
    case when sp.starts_at is not null and sp.ends_at is not null
         then (d.wd + sp.starts_at) at time zone 'Europe/London' end,
    case when sp.starts_at is not null and sp.ends_at is not null
         then ((d.wd + case when sp.ends_at <= sp.starts_at then 1 else 0 end) + sp.ends_at) at time zone 'Europe/London' end,
    ot.s, ot.e
  from days d
  join public.employees e on e.id = d.emp
  left join public.shift_patterns sp on sp.id = e.shift_pattern_id
  left join lateral (
    select min(w.s) as s, max(w.e) as e
    from (
      select (q.on_date + q.starts_at) at time zone 'Europe/London' as s,
             ((q.on_date + case when q.ends_at <= q.starts_at then 1 else 0 end) + q.ends_at) at time zone 'Europe/London' as e
      from public.overtime_responses r
      join public.overtime_requests q on q.id = r.request_id
      left join public.overtime_outcomes o on o.response_id = r.id
      where r.employee_id = d.emp
        and r.decision = 'accepted'
        and q.status <> 'cancelled'
        and q.on_date between d.wd and d.wd + 1
        and (o.outcome is null or o.outcome = 'attended')
    ) w
    -- Only overtime that falls in this working day (06:00 to 06:00 London).
    where w.e > ((d.wd::timestamp + interval '6 hours') at time zone 'Europe/London')
      and w.s < (((d.wd + 1)::timestamp + interval '6 hours') at time zone 'Europe/London')
  ) ot on true;
end;
$$;

revoke all on function public.breaks_shift_windows(date, date, uuid) from public, anon;
grant execute on function public.breaks_shift_windows(date, date, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Supervisor reviews
-- ---------------------------------------------------------------------------
create table if not exists public.break_occurrence_reviews (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references public.employees(id) on delete cascade,
  work_date       date not null,
  -- Which occurrence: "<break start punch id>:<kind>" for a break, or
  -- "<employee id>:<work date>:allowance" for the shift's total.
  occurrence_key  text not null check (length(occurrence_key) between 1 and 200),
  kind            text not null check (kind in (
                    'before_shift', 'outside_shift', 'overlaps_shift_end', 'near_shift_end',
                    'allowance_tolerance', 'allowance_exceeded')),
  status          text not null check (status in ('approved', 'registration_error', 'rejected')),
  justification   text not null check (length(btrim(justification)) between 3 and 1000),
  reviewed_by     uuid not null default auth.uid() references auth.users(id),
  reviewed_at     timestamptz not null default now()
);

create index if not exists break_occurrence_reviews_employee_idx
  on public.break_occurrence_reviews (employee_id, work_date desc);
create index if not exists break_occurrence_reviews_key_idx
  on public.break_occurrence_reviews (occurrence_key, reviewed_at desc);

alter table public.break_occurrence_reviews enable row level security;

drop policy if exists break_occurrence_reviews_read on public.break_occurrence_reviews;
create policy break_occurrence_reviews_read on public.break_occurrence_reviews
  for select to authenticated using (public.can_view_breaks(auth.uid()));
-- No insert, update or delete policy: rows come only from breaks_review_occurrence,
-- and none is ever changed or removed.
revoke insert, update, delete on public.break_occurrence_reviews from anon, authenticated;

create or replace function public.breaks_review_occurrence(
  p_employee uuid, p_work_date date, p_key text, p_kind text, p_status text, p_justification text
)
returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.can_manage_breaks(auth.uid()) then
    raise exception 'Not allowed to review breaks' using errcode = '42501';
  end if;
  if p_justification is null or length(btrim(p_justification)) < 3 then
    raise exception 'Write a justification (at least 3 characters)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employees where id = p_employee) then
    raise exception 'Employee not found' using errcode = '22023';
  end if;
  insert into public.break_occurrence_reviews
    (employee_id, work_date, occurrence_key, kind, status, justification, reviewed_by)
  values (p_employee, p_work_date, p_key, p_kind, p_status, btrim(p_justification), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.breaks_review_occurrence(uuid, date, text, text, text, text) from public, anon;
grant execute on function public.breaks_review_occurrence(uuid, date, text, text, text, text) to authenticated;

create or replace function public.breaks_occurrence_reviews(p_from date, p_to date, p_employee uuid default null)
returns table (
  id uuid, employee_id uuid, work_date date, occurrence_key text, kind text, status text,
  justification text, reviewed_by uuid, reviewer_name text, reviewed_at timestamptz
)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.can_view_breaks(auth.uid()) then
    raise exception 'Not allowed to see clock & breaks' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'Pick a range of up to 62 days' using errcode = '22023';
  end if;
  return query
  select r.id, r.employee_id, r.work_date, r.occurrence_key, r.kind, r.status,
         r.justification, r.reviewed_by, coalesce(nullif(p.name, ''), p.email, 'Unknown'), r.reviewed_at
  from public.break_occurrence_reviews r
  left join public.profiles p on p.id = r.reviewed_by
  where r.work_date between p_from and p_to
    and (p_employee is null or r.employee_id = p_employee)
  order by r.reviewed_at desc;
end;
$$;

revoke all on function public.breaks_occurrence_reviews(date, date, uuid) from public, anon;
grant execute on function public.breaks_occurrence_reviews(date, date, uuid) to authenticated;

notify pgrst, 'reload schema';
