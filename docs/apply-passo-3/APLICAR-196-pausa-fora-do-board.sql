-- BLOCO 196 — Pausa de quem não está no board: aviso no kiosk e ocorrência para o supervisor.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do 191 (e do 188 e 190).

-- ================================================================
-- BLOCO 196
-- 20261222090000_break_not_on_board.sql
-- ================================================================
-- A break by somebody who is not on the board that day (BLOCO 196), 22/12/2026.
--
-- Owner's question (22/12, 08:54): "Daniel Quilo is not on the board today; how could he
-- start a break?" Because the kiosk never reads the board — by design: the board (the
-- plan) and the punches (the record) are separate, and a break is never blocked
-- (BLOCO 190). So nothing here blocks anything either. It makes the gap visible:
--
--   kiosk_board_check(p_fob)  what the board holds for the FOB's person today (the
--                             operational day: before 06:00 London counts as the day
--                             before, as `break_shift_for` reads it). The kiosk shows
--                             "You are not on today's board — tell your supervisor"
--                             (or "marked on holiday / off sick / unpaid leave") after a
--                             pass, and the break is still recorded.
--   not_on_board              a new occurrence kind, one per shift, raised by the scan
--                             when somebody took a break on a day the board has no
--                             working row for them (no row, or holiday / sick / unpaid),
--                             unless the shift is an accepted overtime ask. The
--                             supervisor decides it like the others: approve the
--                             exception, call it a registration error, or reject it.
--
-- Needs BLOCO 191 (outside_shift, the new break_compliance_rows). Nothing is deleted;
-- punches, the board and the existing occurrences are read, never changed.

-- ---------------------------------------------------------------------------
-- 1. What the board holds for one person on one operational day
-- ---------------------------------------------------------------------------
create or replace function public.board_status_on(p_employee uuid, p_day date)
returns text
language sql stable security definer set search_path = public
as $$
  select d.status from public.daily_allocations d
  where d.employee_id = p_employee and d.on_date = p_day
  order by (d.status in ('assigned', 'overtime', 'training', 'other_department')) desc, d.updated_at desc nulls last
  limit 1;
$$;

revoke all on function public.board_status_on(uuid, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. The kiosk asks after a pass (read only; same gate as the punch itself)
-- ---------------------------------------------------------------------------
create or replace function public.kiosk_board_check(p_fob text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_emp    uuid;
  v_day    date := ((now() at time zone 'Europe/London') - interval '6 hours')::date;
  v_status text;
  v_ot     boolean;
begin
  if not public.can_punch_kiosk(auth.uid()) then
    raise exception 'This login cannot use the break kiosk' using errcode = '42501';
  end if;
  select k.id into v_emp from public.kiosk_person(p_fob) k;
  if v_emp is null then
    return null;
  end if;
  v_status := public.board_status_on(v_emp, v_day);
  -- Overtime a supervisor accepted them for counts as planned, board row or not.
  select exists (
    select 1 from public.overtime_responses r
    join public.overtime_requests q on q.id = r.request_id
    where r.employee_id = v_emp and r.decision = 'accepted' and q.status <> 'cancelled' and q.on_date = v_day
  ) into v_ot;
  return jsonb_build_object(
    'day', v_day,
    'status', v_status,
    'on_board', v_ot or coalesce(v_status in ('assigned', 'overtime', 'training', 'other_department'), false));
end;
$$;

revoke all on function public.kiosk_board_check(text) from public, anon;
grant execute on function public.kiosk_board_check(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The new occurrence kind
-- ---------------------------------------------------------------------------
alter table public.break_compliance_occurrences drop constraint if exists break_compliance_occurrences_kind_check;
alter table public.break_compliance_occurrences add constraint break_compliance_occurrences_kind_check
  check (kind in ('over_allowance', 'near_shift_end', 'beyond_shift_end', 'outside_shift', 'not_on_board'));

-- ---------------------------------------------------------------------------
-- 4. The monitor: BLOCO 191's scan, plus not_on_board (one per shift, on its first break)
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
  v_board  text;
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
    v_board := case when r.break_no = 1 then public.board_status_on(r.employee_id, r.work_date) end;
    foreach v_kind in array array['over_allowance', 'near_shift_end', 'beyond_shift_end', 'outside_shift', 'not_on_board'] loop
      continue when v_kind = 'over_allowance'
        and not (r.standing = 'over' and r.used_so_far > r.limit_min and r.used_so_far - r.minutes <= r.limit_min);
      continue when v_kind = 'near_shift_end' and not r.near_end;
      continue when v_kind = 'beyond_shift_end' and not r.beyond_end;
      continue when v_kind = 'outside_shift' and not r.outside_end;
      continue when v_kind = 'not_on_board'
        and not (r.break_no = 1 and r.overtime_request_id is null
                 and coalesce(v_board not in ('assigned', 'overtime', 'training', 'other_department'), true));

      v_key := r.employee_id::text || '|' || v_kind || '|' ||
               case when v_kind in ('over_allowance', 'not_on_board') then r.shift_start::text else r.start_id::text end;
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
        'board_status', case when v_kind = 'not_on_board' then coalesce(v_board, 'none') end,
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

notify pgrst, 'reload schema';
