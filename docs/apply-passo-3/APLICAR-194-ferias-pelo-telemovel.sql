-- BLOCO 194 — O funcionário pede férias pelo telemóvel; quem já aprova no Annual Leave decide.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa de leave_requests, my_employee_id(), has_action() e notifications.kind.

-- ================================================================
-- BLOCO 194
-- 20261221220000_employee_requests_leave.sql
-- ================================================================
-- The employee asks for leave from their phone (BLOCO 194), 21/12/2026.
--
-- Owner's decision: an employee raises a holiday or unpaid-leave request from the
-- employee portal, and the people who already decide leave on the Annual Leave screen
-- (`workforce.manage`) approve or reject it there, exactly as before. Nothing here
-- approves anything, writes the board or touches the payroll record: approval stays
-- on the Leave screen, which writes both records when Approve is pressed.
--
--   request_my_leave    insert one PENDING request for the caller's own badge
--                       (`my_employee_id()`), today or later, at most 366 days long,
--                       not overlapping a pending or approved request of theirs. Every
--                       approver gets a bell row (and a push) pointing at the Leave screen.
--   cancel_my_leave     the caller withdraws their own request while it is still pending.
--   my_leave_requests   the caller's own requests from 60 days back, newest first.
--   leave_requests_tell_the_employee
--                       when a pending request the employee raised is approved or
--                       rejected, the employee gets a bell row (and a push).
--
-- Notice: there is no minimum. The phone warns under 14 days' notice; the approver
-- decides. Sick leave is not requested here: that is reported, not asked.
--
-- RLS on leave_requests is unchanged: an employee still cannot read or write the
-- table. These functions are the only way in, and each answers for the caller alone.

create or replace function public.request_my_leave(
  p_kind text, p_start date, p_end date, p_working_days integer default null, p_note text default null
)
returns uuid
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_emp uuid := public.my_employee_id();
  v_name text;
  v_today date := (now() at time zone 'Europe/London')::date;
  v_id uuid;
  v_days text;
begin
  if auth.uid() is null or v_emp is null then
    raise exception 'Link your badge before asking for leave' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('holiday', 'unpaid') then
    raise exception 'Ask for holiday or unpaid leave' using errcode = '22023';
  end if;
  if p_start is null or p_end is null or p_end < p_start then
    raise exception 'The last day is before the first: check the dates' using errcode = '22023';
  end if;
  if p_start < v_today then
    raise exception 'Leave starts today or later' using errcode = '22023';
  end if;
  if p_end - p_start + 1 > 366 then
    raise exception 'That is more than a year: check the year on both dates' using errcode = '22023';
  end if;
  if p_working_days is not null and (p_working_days < 0 or p_working_days > 366) then
    raise exception 'Working days out of range' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.leave_requests r
     where r.employee_id = v_emp and r.status in ('pending', 'approved')
       and r.start_date <= p_end and r.end_date >= p_start
  ) then
    raise exception 'You already have leave asked for or booked on some of these days' using errcode = '23505';
  end if;

  insert into public.leave_requests (employee_id, kind, start_date, end_date, working_days, note, status, requested_by)
  values (v_emp, p_kind, p_start, p_end, p_working_days, nullif(left(btrim(coalesce(p_note, '')), 500), ''), 'pending', auth.uid())
  returning id into v_id;

  select full_name into v_name from public.employees where id = v_emp;
  v_days := case when p_working_days is null then '' else ' (' || p_working_days || ' working day' || case when p_working_days = 1 then '' else 's' end || ')' end;

  insert into public.notifications (user_id, kind, title, body, priority, action_url)
  select distinct ur.user_id, 'leave_request',
         left(coalesce(v_name, 'An employee') || ' asked for ' || case when p_kind = 'holiday' then 'holiday' else 'unpaid leave' end, 200),
         left(to_char(p_start, 'DD/MM/YYYY') || case when p_end <> p_start then ' to ' || to_char(p_end, 'DD/MM/YYYY') else '' end
              || v_days || '. Approve or reject it on Annual Leave.', 200),
         'medium', '/dashboard/leave'
    from public.user_roles ur
   where ur.user_id <> auth.uid()
     and public.has_action(ur.user_id, 'workforce.manage', array['admin']::app_role[]);

  return v_id;
end;
$$;

revoke all on function public.request_my_leave(text, date, date, integer, text) from public, anon;
grant execute on function public.request_my_leave(text, date, date, integer, text) to authenticated;

create or replace function public.cancel_my_leave(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_emp uuid := public.my_employee_id();
begin
  if auth.uid() is null or v_emp is null then
    raise exception 'Link your badge first' using errcode = '42501';
  end if;
  update public.leave_requests
     set status = 'cancelled', decided_by = auth.uid(), decided_at = now()
   where id = p_id and employee_id = v_emp and status = 'pending';
  if not found then
    raise exception 'Only a request still waiting for a decision can be withdrawn' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.cancel_my_leave(uuid) from public, anon;
grant execute on function public.cancel_my_leave(uuid) to authenticated;

create or replace function public.my_leave_requests()
returns table (
  id uuid, kind text, start_date date, end_date date, working_days integer, note text,
  status text, created_at timestamptz, decided_at timestamptz
)
language sql stable security definer set search_path = public
as $$
  select r.id, r.kind, r.start_date, r.end_date, r.working_days, r.note, r.status, r.created_at, r.decided_at
    from public.leave_requests r
   where r.employee_id = public.my_employee_id()
     and public.my_employee_id() is not null
     and r.end_date >= ((now() at time zone 'Europe/London')::date - 60)
   order by r.start_date desc, r.created_at desc
   limit 100;
$$;

revoke all on function public.my_leave_requests() from public, anon;
grant execute on function public.my_leave_requests() to authenticated;

create or replace function public.leave_requests_tell_the_employee()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if old.status = 'pending' and new.status in ('approved', 'rejected')
     and new.requested_by is not null
     and new.requested_by is distinct from new.decided_by then
    insert into public.notifications (user_id, kind, title, body, priority, action_url)
    values (
      new.requested_by, 'leave_decided',
      case when new.status = 'approved' then 'Leave approved' else 'Leave not approved' end,
      left(to_char(new.start_date, 'DD/MM/YYYY')
           || case when new.end_date <> new.start_date then ' to ' || to_char(new.end_date, 'DD/MM/YYYY') else '' end
           || case when new.status = 'approved' then ': it is on your rota.' else ': speak to your supervisor if you need it.' end, 200),
      'medium', '/dashboard/my-home'
    );
  end if;
  return new;
end;
$$;

revoke all on function public.leave_requests_tell_the_employee() from public, anon, authenticated;

drop trigger if exists leave_requests_tell_the_employee on public.leave_requests;
create trigger leave_requests_tell_the_employee
  after update of status on public.leave_requests
  for each row execute function public.leave_requests_tell_the_employee();

notify pgrst, 'reload schema';
