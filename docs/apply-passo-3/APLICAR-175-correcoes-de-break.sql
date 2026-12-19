-- APLICAR 175 — o admin corrige os registos de break, e o rasto dos breaks por linha e data (decidido 18/12/2026).
-- Lê o Headcount (daily_allocations) para saber a linha de cada dia; nunca o escreve.
--
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp) no painel do
-- Supabase. Precisa do BLOCO 174 aplicado antes. Depois, correr VERIFY-175.

-- ================================================================
-- BLOCO 175
-- 20261218230000_breaks_admin_corrections.sql
-- ================================================================
-- Clock & breaks: the admin corrects a person's punches, and the break trail by line and date (BLOCO 175).
-- Safe to paste again: the column is IF NOT EXISTS, the constraint is dropped and re-added, the functions replaced.

-- Clock & breaks: the admin corrects a person's punches (BLOCO 175).
--
-- Decided 18/12/2026: whoever manages breaks has control over each employee's record —
-- end a break somebody forgot to end, add a punch the kiosk missed — and every such
-- punch says it came from an admin, who, and why. Nothing is overwritten: a wrong punch
-- is still removed as before (time_punches_delete), and a correction is a new row.
--
-- And the trail by line and date: an employee does not always work the same line, so
-- each break is shown against the line the Headcount board had them on that day. The
-- board is READ, never written: it is the plan, the punches are the record, and neither
-- corrects the other (AGENTS.md). Nothing here touches attendance_days.

alter table public.time_punches add column if not exists note text;

do $$ begin
  alter table public.time_punches drop constraint if exists time_punches_source_check;
  alter table public.time_punches
    add constraint time_punches_source_check check (source in ('kiosk', 'auto', 'admin'));
end $$;

create or replace function public.breaks_admin_punch(p_employee uuid, p_kind text, p_at timestamptz, p_note text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.can_manage_breaks(auth.uid()) then
    raise exception 'Not allowed to correct breaks' using errcode = '42501';
  end if;
  if p_kind not in ('clock_in', 'break_start', 'break_end', 'clock_out') then
    raise exception 'Unknown punch: %', p_kind using errcode = '22023';
  end if;
  if p_at is null or p_at > now() + interval '5 minutes' or p_at < now() - interval '31 days' then
    raise exception 'The time must be within the last 31 days and not in the future' using errcode = '22023';
  end if;
  if coalesce(btrim(p_note), '') = '' then
    raise exception 'Say why: a correction needs a reason' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employees where id = p_employee) then
    raise exception 'No such employee' using errcode = 'P0002';
  end if;
  insert into public.time_punches (employee_id, kind, punched_at, source, device, note)
  values (p_employee, p_kind, p_at, 'admin', 'admin', left(btrim(p_note), 300))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'kind', p_kind, 'punched_at', p_at);
end;
$$;

revoke all on function public.breaks_admin_punch(uuid, text, timestamptz, text) from public, anon;
grant execute on function public.breaks_admin_punch(uuid, text, timestamptz, text) to authenticated;

-- ---------------------------------------------------------------------------
-- The breaks, one row each, with the line the board had the person on that day
-- ---------------------------------------------------------------------------
-- The working day of a break is its London time minus 6 hours: a night shift that
-- starts at 18:00 keeps its 02:00 break on the day it began, and a day shift (06:00 on)
-- is on its own date. A break still running has no end and counts to now.
create or replace function public.breaks_report(p_from date, p_to date, p_employee uuid default null)
returns table (
  work_date date, shift text, line text, line_kind text, board_status text,
  employee_id uuid, full_name text, department text,
  break_start timestamptz, break_end timestamptz, minutes integer,
  start_how text, end_how text, start_note text, end_note text,
  allowance_min integer, start_id uuid, end_id uuid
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
  with ev as (
    select t.id, t.employee_id, t.kind, t.punched_at, t.source, t.device, t.note,
           lead(t.kind)       over w as next_kind,
           lead(t.punched_at) over w as next_at,
           lead(t.id)         over w as next_id,
           lead(t.source)     over w as next_source,
           lead(t.device)     over w as next_device,
           lead(t.note)       over w as next_note
    from public.time_punches t
    where t.kind in ('break_start', 'break_end')
      and t.punched_at >= ((p_from::timestamp + interval '6 hours') at time zone 'Europe/London')
      and t.punched_at <  (((p_to + 1)::timestamp + interval '6 hours' + interval '16 hours') at time zone 'Europe/London')
      and (p_employee is null or t.employee_id = p_employee)
    window w as (partition by t.employee_id order by t.punched_at, t.id)
  ), pairs as (
    select e.*,
           ((e.punched_at at time zone 'Europe/London') - interval '6 hours')::date as wd,
           case when e.next_kind = 'break_end' then e.next_at end as ended_at
    from ev e
    where e.kind = 'break_start'
  )
  select
    p.wd, da.shift, ha.name, ha.kind, da.status,
    p.employee_id, emp.full_name, emp.department,
    p.punched_at, p.ended_at,
    floor(extract(epoch from (coalesce(p.ended_at, now()) - p.punched_at)) / 60)::integer,
    case when p.source = 'admin' then 'admin' when p.device like '%:keypad' then 'typed' when p.device like '%:qr' then 'qr' else 'fob' end,
    case when p.ended_at is null then null
         when p.next_source = 'admin' then 'admin' when p.next_source = 'auto' then 'auto'
         when p.next_device like '%:keypad' then 'typed' when p.next_device like '%:qr' then 'qr' else 'fob' end,
    p.note, case when p.ended_at is not null then p.next_note end,
    a.allowance_min, p.id, case when p.ended_at is not null then p.next_id end
  from pairs p
  join public.employees emp on emp.id = p.employee_id
  left join lateral (
    select d.shift, d.status, d.area_id from public.daily_allocations d
    where d.employee_id = p.employee_id and d.on_date = p.wd
    order by (d.status in ('assigned', 'overtime')) desc, d.updated_at desc nulls last
    limit 1
  ) da on true
  left join public.headcount_areas ha on ha.id = da.area_id
  cross join lateral public.break_allowance(p.employee_id) a
  where p.wd between p_from and p_to
  order by p.wd desc, ha.name nulls last, emp.full_name, p.punched_at;
end;
$$;

revoke all on function public.breaks_report(date, date, uuid) from public, anon;
grant execute on function public.breaks_report(date, date, uuid) to authenticated;

notify pgrst, 'reload schema';
