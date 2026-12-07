-- Publish hours-only payslip drafts for review. Never marks pay approved or paid.
-- Each selected person is announced once per period; the existing notification_push
-- trigger handles phones with enabled push. No new function deployment is required.
create table public.payslip_review_notices (
  period_id uuid not null references public.workforce_payroll_periods(id),
  employee_id uuid not null references public.employees(id),
  user_id uuid not null references public.profiles(id),
  published_by uuid not null references public.profiles(id),
  published_at timestamptz not null default now(),
  primary key (period_id, employee_id)
);
grant select on public.payslip_review_notices to authenticated;
grant all on public.payslip_review_notices to service_role;
alter table public.payslip_review_notices enable row level security;
create policy "Own review notices or payroll office" on public.payslip_review_notices
  for select to authenticated using (
    user_id = (select auth.uid()) or
    public.has_action((select auth.uid()), 'workforce.view', array['admin']::public.app_role[])
  );

create or replace function public.publish_payslip_reviews(p_period_id uuid, p_employee_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_period public.workforce_payroll_periods%rowtype;
  v_sent integer;
  v_already integer;
  v_requested integer;
  v_eligible integer;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and active)
     or not public.has_action(auth.uid(), 'workforce.manage', array['admin']::public.app_role[]) then
    raise exception 'Not authorized to publish payslip reviews' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_employee_ids), 0) = 0 or cardinality(p_employee_ids) > 5000 then
    raise exception 'Select between 1 and 5000 employees' using errcode = '22023';
  end if;
  select * into v_period from public.workforce_payroll_periods where id = p_period_id;
  if not found then raise exception 'Pay period not found' using errcode = '22023'; end if;
  if v_period.end_date >= (now() at time zone 'Europe/London')::date then
    raise exception 'The pay period must have ended before publication' using errcode = '22023';
  end if;
  -- Serializes concurrent publishes for this period, including retries.
  perform pg_advisory_xact_lock(hashtextextended(p_period_id::text, 0));
  select count(distinct id) into v_requested from unnest(p_employee_ids) id where id is not null;
  select count(*) into v_eligible from public.employees e
    join public.profiles p on p.id = e.user_id and p.active
    where e.id = any(p_employee_ids)
      and (e.started_on is null or e.started_on <= v_period.end_date)
      and (e.left_on is null or e.left_on >= v_period.start_date);
  with claimed as (
    insert into public.payslip_review_notices(period_id, employee_id, user_id, published_by)
    select p_period_id, e.id, e.user_id, auth.uid() from public.employees e
      join public.profiles p on p.id = e.user_id and p.active
      where e.id = any(p_employee_ids)
        and (e.started_on is null or e.started_on <= v_period.end_date)
        and (e.left_on is null or e.left_on >= v_period.start_date)
    on conflict (period_id, employee_id) do nothing
    returning user_id
  ), notices as (
    insert into public.notifications(user_id, kind, title, body, priority, action_url)
    select user_id, 'payslip_review', 'Your payslip hours are ready to review',
      'Please check your hours, overtime and time off for ' || v_period.name ||
      ' in My Attendance. This is an hours-only draft, not your official payslip. Contact the office if anything is incorrect.',
      'medium', '/dashboard/my-attendance?from=' || v_period.start_date::text ||
        '&to=' || v_period.end_date::text || '&payslip=1'
    from claimed returning id
  ) select count(*) into v_sent from notices;
  v_already := v_eligible - v_sent;
  return jsonb_build_object('sent', v_sent, 'already_notified', v_already,
    'unavailable', v_requested - v_eligible);
end;
$$;
revoke all on function public.publish_payslip_reviews(uuid, uuid[]) from public, anon;
grant execute on function public.publish_payslip_reviews(uuid, uuid[]) to authenticated;
notify pgrst, 'reload schema';
