-- BLOCO 191 — Tracker de pausas: fora do turno (+N min) e verificações por pausa.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do 190.

-- ================================================================
-- BLOCO 191
-- 20261220220000_break_tracker_outside_shift.sql
-- ================================================================
-- Employee break tracker: outside the shift, and the checks per break (BLOCO 191), 20/12/2026.
--
-- Builds on BLOCO 190. Owner's rules, evaluated per break on full date-times so
-- overnight shifts work, against the shift end moved by approved overtime:
--   normal            the break is inside the shift
--   near_shift_end    it starts in the last `near_shift_end_min` minutes of the shift
--   beyond_shift_end  ("overlaps the shift end") it starts earlier, inside the shift,
--                     and ends after the end
--   outside_shift     it starts at or after the end: "+N min after shift end"
--                     (shift ends 18:00, break 18:27: outside the shift, +27 min)
--   over_allowance    the shift's breaks pass the allowance + tolerance (unchanged)
--
-- BLOCO 190 counted a break that started after the end as near_shift_end. Those
-- occurrences are reclassified as outside_shift here, once, each with a 'reclassified'
-- row in the audit saying what it was. Nothing is deleted, and the status, the
-- decision and what was detected stay as they were.
--
-- `break_compliance_by_employee` now also returns, per break, the minutes from the shift
-- end and the occurrences recorded for it (and for its shift), so the tracker can show
-- which ones a supervisor has already settled.

-- ---------------------------------------------------------------------------
-- 1. The new kind, and the audit action for the one-off reclassification
-- ---------------------------------------------------------------------------
alter table public.break_compliance_occurrences drop constraint if exists break_compliance_occurrences_kind_check;
alter table public.break_compliance_occurrences add constraint break_compliance_occurrences_kind_check
  check (kind in ('over_allowance', 'near_shift_end', 'beyond_shift_end', 'outside_shift'));

alter table public.break_compliance_audit drop constraint if exists break_compliance_audit_action_check;
alter table public.break_compliance_audit add constraint break_compliance_audit_action_check
  check (action in ('detected', 'decision', 'correction', 'settings_changed', 'punch_removed', 'reclassified'));

-- ---------------------------------------------------------------------------
-- 2. Each break against the shift end
-- ---------------------------------------------------------------------------
-- The output columns change, so the function is dropped and made again (and the one
-- reader that is a SQL dependency with it).
drop function if exists public.break_compliance_by_employee(date, date, uuid);
drop function if exists public.break_compliance_rows(date, date, uuid);

create function public.break_compliance_rows(p_from date, p_to date, p_employee uuid)
returns table (
  employee_id uuid, work_date date, shift_start timestamptz, shift_end timestamptz, effective_end timestamptz,
  overtime_request_id uuid, basis text, allowance_min integer,
  start_id uuid, end_id uuid, orig_start timestamptz, orig_end timestamptz, start_at timestamptz, end_at timestamptz,
  corrected boolean, forgotten boolean, minutes integer, break_no integer, shift_breaks integer,
  shift_used_min integer, used_so_far integer, limit_min integer, standing text,
  near_end boolean, beyond_end boolean, outside_end boolean,
  after_end_min integer, past_end_min integer, window_min integer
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
           -- Where the break ends for these checks: its end, or now while it runs.
           coalesce(b.end_at, case when not b.forgotten then now() end) as ends_for_check,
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
         (w.start_at >= w.effective_end - make_interval(mins => st.window_min) and w.start_at < w.effective_end),
         (w.start_at < w.effective_end - make_interval(mins => st.window_min) and w.ends_for_check > w.effective_end),
         (w.start_at >= w.effective_end),
         floor(extract(epoch from (w.start_at - w.effective_end)) / 60)::integer,
         greatest(0, floor(extract(epoch from (coalesce(w.ends_for_check, w.start_at) - w.effective_end)) / 60))::integer,
         st.window_min
  from w cross join st
  where w.work_date between p_from and p_to;
$$;

revoke all on function public.break_compliance_rows(date, date, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. The monitor, with outside_shift
-- ---------------------------------------------------------------------------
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
  perform pg_advisory_xact_lock(hashtext('break_compliance_scan'));

  for r in select * from public.break_compliance_rows(v_from, v_to, null) loop
    foreach v_kind in array array['over_allowance', 'near_shift_end', 'beyond_shift_end', 'outside_shift'] loop
      continue when v_kind = 'over_allowance'
        and not (r.standing = 'over' and r.used_so_far > r.limit_min and r.used_so_far - r.minutes <= r.limit_min);
      continue when v_kind = 'near_shift_end' and not r.near_end;
      continue when v_kind = 'beyond_shift_end' and not r.beyond_end;
      continue when v_kind = 'outside_shift' and not r.outside_end;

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
        'minutes_after_end', r.after_end_min,
        'minutes_past_end', case when r.past_end_min > 0 then r.past_end_min end,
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
-- 4. A break that started after the end was counted as near_shift_end: say so once
-- ---------------------------------------------------------------------------
-- The only rewrite of a detected kind there will ever be, made here, with the trigger
-- that forbids it set aside for this statement alone and an audit row per occurrence.
alter table public.break_compliance_occurrences disable trigger break_compliance_occurrences_keep_original;
with moved as (
  update public.break_compliance_occurrences o
     set kind = 'outside_shift',
         dedupe_key = replace(o.dedupe_key, '|near_shift_end|', '|outside_shift|'),
         latest = o.latest || jsonb_build_object('minutes_after_end',
                    floor(extract(epoch from ((o.latest ->> 'break_start')::timestamptz - o.effective_end)) / 60)::integer),
         updated_at = now()
   where o.kind = 'near_shift_end'
     and (o.latest ->> 'break_start')::timestamptz >= o.effective_end
     and not exists (select 1 from public.break_compliance_occurrences x
                     where x.dedupe_key = replace(o.dedupe_key, '|near_shift_end|', '|outside_shift|'))
  returning o.id, o.employee_id, o.status
)
insert into public.break_compliance_audit (actor, action, occurrence_id, employee_id, from_status, to_status, details)
select null, 'reclassified', m.id, m.employee_id, m.status, m.status,
       jsonb_build_object('from_kind', 'near_shift_end', 'to_kind', 'outside_shift',
                          'why', 'The break started at or after the end of the shift (BLOCO 191).')
from moved m;
alter table public.break_compliance_occurrences enable trigger break_compliance_occurrences_keep_original;

-- ---------------------------------------------------------------------------
-- 5. What the tracker reads, per break
-- ---------------------------------------------------------------------------
create function public.break_compliance_by_employee(p_from date, p_to date, p_employee uuid default null)
returns table (
  employee_id uuid, full_name text, department text, work_date date,
  shift_start timestamptz, shift_end timestamptz, effective_end timestamptz, overtime boolean, basis text,
  allowance_min integer, limit_min integer, shift_used_min integer, shift_breaks integer, standing text,
  start_id uuid, start_at timestamptz, end_at timestamptz, orig_start timestamptz, orig_end timestamptz,
  corrected boolean, forgotten boolean, minutes integer, near_end boolean, beyond_end boolean,
  open_alerts integer,
  outside_end boolean, after_end_min integer, past_end_min integer, window_min integer,
  break_occurrences jsonb, shift_occurrences jsonb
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
           where o.employee_id = r.employee_id and o.shift_start = r.shift_start and o.status = 'open'),
         r.outside_end, r.after_end_min, r.past_end_min, r.window_min,
         coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'status', o.status) order by o.detected_at)
                   from public.break_compliance_occurrences o
                   where o.break_start_id = r.start_id and o.kind <> 'over_allowance'), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'status', o.status) order by o.detected_at)
                   from public.break_compliance_occurrences o
                   where o.employee_id = r.employee_id and o.shift_start = r.shift_start and o.kind = 'over_allowance'), '[]'::jsonb)
  from public.break_compliance_rows(p_from, p_to, p_employee) r
  join public.employees e on e.id = r.employee_id
  order by e.full_name, r.shift_start desc, r.start_at;
end;
$$;

revoke all on function public.break_compliance_by_employee(date, date, uuid) from public, anon;
grant execute on function public.break_compliance_by_employee(date, date, uuid) to authenticated;

notify pgrst, 'reload schema';
