-- BLOCO 197 — Compliance das pausas automática: o sistema aprova o que é menor, avisa os supervisores do resto, decisão em lote.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do 191, 193 e 196.

-- ================================================================
-- BLOCO 197
-- 20261222093000_break_compliance_automatic.sql
-- ================================================================
-- Break compliance on its own (BLOCO 197), 22/12/2026.
--
-- Owner's request: supervisors should not check every occurrence one by one. The system
-- decides what is minor and clear, tells the supervisors only about what needs a person,
-- and lets them decide many at once.
--
-- 1. Automatic review (`punch_settings.auto_review_enabled`, on by default). Once a
--    shift has ended (its effective end + 15 min, so the minutes are final), an open
--    occurrence is approved by the system when:
--      - it no longer applies (a correction, or overtime approved afterwards);
--      - it is near_shift_end: a break that started inside the window, inside the shift;
--      - it overlapped the end, started outside, or went over the allowance by no more
--        than `auto_review_grace_min` minutes (default 5).
--    Never for someone who is a recurring pattern: their occurrences always go to a
--    supervisor. An automatic decision has no decider (`decided_by` null), a
--    justification beginning "Automatic:", and an audit row like any other.
-- 2. One alert per supervisor per run, in the bell and on the phone (the bell's insert
--    trigger pushes it), listing what needs review, linking to the Compliance tab.
--    Each occurrence is announced once (`notified_at`).
-- 3. `break_occurrence_decide_many`: one justification for many occurrences, each
--    decided through `break_occurrence_decide` (so every rule holds, one audit row each);
--    the ones it may not decide (your own break, already decided) are skipped and named.
-- 4. pg_cron runs scan → automatic review → alert every 5 minutes.
--
-- Needs BLOCO 191 (outside_shift), 193 (the decision with segregation of duties) and 196
-- (not_on_board: never settled automatically, it always goes to a supervisor).
-- Run against a scratch Postgres 16 on 22/12/2026 with 190, 191, 193 and 196 before it:
-- claude/testes/break-compliance-scratch (the scenarios and what each must give).

-- ---------------------------------------------------------------------------
-- 1. Settings, and the announced-once mark
-- ---------------------------------------------------------------------------
alter table public.punch_settings
  add column if not exists auto_review_enabled   boolean not null default true,
  add column if not exists auto_review_grace_min integer not null default 5;

alter table public.punch_settings drop constraint if exists punch_settings_auto_review_grace_min_check;
alter table public.punch_settings add constraint punch_settings_auto_review_grace_min_check
  check (auto_review_grace_min between 0 and 30);

alter table public.break_compliance_occurrences add column if not exists notified_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Who is a recurring pattern right now (one rule for every reader)
-- ---------------------------------------------------------------------------
create or replace function public.break_compliance_is_recurring(p_employee uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select count(*) >= coalesce((select s.recurring_threshold from public.punch_settings s where s.id), 3)
  from public.break_compliance_occurrences o
  where o.employee_id = p_employee
    and o.status in ('open', 'rejected')
    and o.work_date > (now() at time zone 'Europe/London')::date
                      - coalesce((select s.recurring_period_days from public.punch_settings s where s.id), 30);
$$;

revoke all on function public.break_compliance_is_recurring(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. The automatic review
-- ---------------------------------------------------------------------------
-- Why the system may settle one occurrence, or null when a supervisor must.
create or replace function public.break_compliance_auto_reason(o public.break_compliance_occurrences, p_grace integer)
returns text language sql stable set search_path = public
as $$
  select case
    when coalesce((o.latest ->> 'still_applies')::boolean, true) = false
      then 'Automatic: no longer applies (a correction, or overtime approved afterwards).'
    when o.kind = 'near_shift_end'
      then 'Automatic: the break started inside the Near Shift End window, within the shift.'
    when o.kind = 'beyond_shift_end' and coalesce((o.latest ->> 'minutes_past_end')::integer, 0) <= p_grace
      then format('Automatic: ran %s min past the shift end, within the %s min grace.',
                  coalesce((o.latest ->> 'minutes_past_end')::integer, 0), p_grace)
    when o.kind = 'outside_shift' and coalesce((o.latest ->> 'minutes_after_end')::integer, 0) <= p_grace
      then format('Automatic: started %s min after the shift end, within the %s min grace.',
                  greatest(0, coalesce((o.latest ->> 'minutes_after_end')::integer, 0)), p_grace)
    when o.kind = 'over_allowance' and coalesce((o.latest ->> 'minutes_over')::integer, 0) <= p_grace
      then format('Automatic: %s min over the limit, within the %s min grace.',
                  coalesce((o.latest ->> 'minutes_over')::integer, 0), p_grace)
  end;
$$;

revoke all on function public.break_compliance_auto_reason(public.break_compliance_occurrences, integer) from public, anon, authenticated;

create or replace function public.break_compliance_auto_review()
returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_set    record;
  o        public.break_compliance_occurrences%rowtype;
  v_reason text;
  v_count  integer := 0;
begin
  -- Run by pg_cron only: no user decides through this door.
  if auth.uid() is not null then
    raise exception 'The automatic review runs on the server only' using errcode = '42501';
  end if;
  select * into v_set from public.punch_settings s where s.id;
  if not coalesce(v_set.auto_review_enabled, true) then
    return 0;
  end if;

  for o in
    select * from public.break_compliance_occurrences x
    where x.status = 'open'
      and x.effective_end + interval '15 minutes' <= now()
      and coalesce((x.latest ->> 'running')::boolean, false) = false
    order by x.detected_at
    for update skip locked
  loop
    continue when public.break_compliance_is_recurring(o.employee_id);
    v_reason := public.break_compliance_auto_reason(o, coalesce(v_set.auto_review_grace_min, 5));
    continue when v_reason is null;

    update public.break_compliance_occurrences
       set status = 'approved_exception', justification = v_reason,
           decided_at = now(), decided_by = null, updated_at = now()
     where id = o.id;
    insert into public.break_compliance_audit (actor, action, occurrence_id, employee_id, from_status, to_status, justification, details)
    values (null, 'decision', o.id, o.employee_id, 'open', 'approved_exception', v_reason,
            jsonb_build_object('kind', o.kind, 'work_date', o.work_date, 'automatic', true));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.break_compliance_auto_review() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. One alert per supervisor for what needs a person
-- ---------------------------------------------------------------------------
create or replace function public.break_compliance_alert()
returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_ids     uuid[];
  v_lines   text;
  v_n       integer;
  v_red     boolean;
  v_sent    integer := 0;
begin
  if auth.uid() is not null then
    raise exception 'Alerts are sent by the server only' using errcode = '42501';
  end if;

  -- Open, final (the shift has ended, so the automatic review had its chance), and not
  -- announced yet.
  select array_agg(o.id order by o.work_date, o.detected_at),
         count(*)::integer,
         bool_or(o.kind in ('outside_shift', 'over_allowance', 'not_on_board')),
         string_agg(e.full_name || ' — ' ||
           case o.kind
             when 'outside_shift'    then format('break outside the shift (+%s min)', greatest(0, coalesce((o.latest ->> 'minutes_after_end')::integer, 0)))
             when 'over_allowance'   then format('over the break allowance (%s min over)', coalesce((o.latest ->> 'minutes_over')::integer, 0))
             when 'beyond_shift_end' then format('break overlapped the shift end (%s min)', coalesce((o.latest ->> 'minutes_past_end')::integer, 0))
             when 'not_on_board'     then 'break on a day not on the board'
             when 'near_shift_end'   then 'break near the shift end'
             else replace(o.kind, '_', ' ')
           end
           || case when public.break_compliance_is_recurring(o.employee_id) then ' · recurring pattern' else '' end,
           E'\n' order by o.work_date, o.detected_at)
    into v_ids, v_n, v_red, v_lines
  from public.break_compliance_occurrences o
  join public.employees e on e.id = o.employee_id
  where o.status = 'open'
    and o.notified_at is null
    and o.effective_end + interval '15 minutes' <= now();

  if coalesce(v_n, 0) = 0 then
    return 0;
  end if;

  -- Every supervisor who may decide (breaks.review), once each.
  insert into public.notifications (user_id, title, body, priority, action_url, kind)
  select r.user_id,
         case when v_n = 1 then 'Break review: 1 occurrence needs you' else format('Break review: %s occurrences need you', v_n) end,
         left(v_lines, 1800),
         case when v_red then 'high' else 'medium' end,
         '/dashboard/breaks?tab=compliance',
         'break_review'
  from (select distinct ur.user_id from public.user_roles ur
        where public.can_review_breaks(ur.user_id)) r;
  get diagnostics v_sent = row_count;

  update public.break_compliance_occurrences set notified_at = now() where id = any (v_ids);
  return v_sent;
end;
$$;

revoke all on function public.break_compliance_alert() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Decide many at once
-- ---------------------------------------------------------------------------
create or replace function public.break_occurrence_decide_many(p_ids uuid[], p_status text, p_justification text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_id      uuid;
  v_done    integer := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  if not public.can_review_breaks(auth.uid()) then
    raise exception 'Only an authorised supervisor can decide on break occurrences' using errcode = '42501';
  end if;
  if p_status not in ('approved_exception', 'registration_error', 'rejected') then
    raise exception 'Decide many as approved, registration error or rejected' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_justification, ''))) < 5 then
    raise exception 'A justification is required for every decision' using errcode = '22023';
  end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 200 then
    raise exception 'Pick 1 to 200 occurrences' using errcode = '22023';
  end if;

  foreach v_id in array p_ids loop
    begin
      perform public.break_occurrence_decide(v_id, p_status, p_justification, null, null);
      v_done := v_done + 1;
    exception when others then
      v_skipped := v_skipped || jsonb_build_object('id', v_id, 'reason', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('decided', v_done, 'skipped', v_skipped);
end;
$$;

revoke all on function public.break_occurrence_decide_many(uuid[], text, text) from public, anon;
grant execute on function public.break_occurrence_decide_many(uuid[], text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. The list says which decisions were the system's
-- ---------------------------------------------------------------------------
drop function if exists public.break_compliance_list(date, date, text, uuid);

create function public.break_compliance_list(
  p_from date, p_to date, p_status text default null, p_employee uuid default null)
returns table (
  id uuid, employee_id uuid, full_name text, department text, kind text, status text, work_date date,
  shift_start timestamptz, shift_end timestamptz, effective_end timestamptz, overtime boolean,
  original jsonb, latest jsonb, justification text, detected_at timestamptz, decided_at timestamptz,
  decided_by_name text, corrections integer, recent_count integer, recurring boolean,
  decided_automatically boolean, notified_at timestamptz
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
         coalesce(rc.n, 0) >= coalesce(v_set.threshold, 3),
         (o.decided_at is not null and o.decided_by is null),
         o.notified_at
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

-- ---------------------------------------------------------------------------
-- 7. Every 5 minutes: find, settle what is minor, alert about the rest
-- ---------------------------------------------------------------------------
create or replace function public.break_compliance_run()
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_found integer;
  v_auto  integer;
  v_sent  integer;
begin
  if auth.uid() is not null then
    raise exception 'The compliance run is the server''s' using errcode = '42501';
  end if;
  v_found := public.break_compliance_scan(2);
  v_auto  := public.break_compliance_auto_review();
  v_sent  := public.break_compliance_alert();
  return jsonb_build_object('found', v_found, 'auto_approved', v_auto, 'alerts', v_sent);
end;
$$;

revoke all on function public.break_compliance_run() from public, anon, authenticated;

-- The job keeps its name, so this replaces BLOCO 190's scan-only schedule.
select cron.schedule('break-compliance-scan', '*/5 * * * *', $cron$ select public.break_compliance_run(); $cron$);

notify pgrst, 'reload schema';
