-- BLOCO 186 — O quiosque diz quantos breaks a pessoa já fez no turno (tolerância de 5 min por break).
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.

-- ================================================================
-- BLOCO 186
-- 20261219160000_the_kiosk_counts_the_breaks.sql
-- ================================================================
-- The kiosk counts the shift's breaks (BLOCO 186), 19/12/2026.
--
-- Owner's decision: the 75 minutes are usually split into three breaks, and each break
-- taken earns 5 minutes of tolerance, up to three (so 90 at most). The rule itself lives
-- in the app (`src/lib/breakRule.ts`), where every screen reads it; what the kiosk was
-- missing is how many breaks the person has taken this shift. `kiosk_whois` and
-- `kiosk_punch` now say so in `breaks`. Nothing else in them changes: `kiosk_punch` is
-- BLOCO 184's, byte for byte, with the one extra field.
--
-- `break_count` is an internal helper like `break_used_minutes` (BLOCO 185): closed to
-- the API, called only by these SECURITY DEFINER functions.

create or replace function public.break_count(p_employee uuid, p_from timestamptz)
returns integer
language sql stable security definer set search_path = public
as $$
  select count(*)::integer from public.time_punches
  where employee_id = p_employee and kind = 'break_start' and punched_at >= p_from;
$$;

revoke all on function public.break_count(uuid, timestamptz) from public, anon, authenticated;

create or replace function public.kiosk_whois(p_fob text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_emp record;
  v_state record;
  v_allow record;
begin
  if not public.can_punch_kiosk(auth.uid()) then
    raise exception 'This login cannot use the break kiosk' using errcode = '42501';
  end if;
  select e.id, e.full_name into v_emp
  from public.employee_fobs f join public.employees e on e.id = f.employee_id
  where f.active and e.active and f.fob_number = public.fob_norm(p_fob)
  limit 1;
  if v_emp.id is null then return null; end if;
  select * into v_state from public.punch_state(v_emp.id);
  select * into v_allow from public.break_allowance(v_emp.id);
  return jsonb_build_object(
    'employee_id', v_emp.id, 'full_name', v_emp.full_name,
    'state', v_state.state, 'since', v_state.since,
    'allowance_min', v_allow.allowance_min,
    'used_min', public.break_used_minutes(v_emp.id, v_allow.shift_start),
    'breaks', public.break_count(v_emp.id, v_allow.shift_start));
end;
$$;

create or replace function public.kiosk_punch(p_fob text, p_kind text, p_device text default null::text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_emp record;
  v_state text;
  v_fob text := public.fob_norm(p_fob);
  v_now timestamptz := clock_timestamp();
begin
  if not public.can_punch_kiosk(auth.uid()) then
    raise exception 'This login cannot use the break kiosk' using errcode = '42501';
  end if;
  if p_kind not in ('clock_in', 'break_start', 'break_end', 'clock_out') then
    raise exception 'Unknown punch: %', p_kind using errcode = '22023';
  end if;
  -- BLOCO 184: a break ends at the production kiosk, once there is one.
  if p_kind = 'break_end'
     and exists (select 1 from public.kiosk_login_station where station = 'break_end')
     and coalesce(public.my_kiosk_station(), '') <> 'break_end' then
    raise exception 'End your break at the production kiosk' using errcode = '42501';
  end if;
  select e.id, e.full_name into v_emp
  from public.employee_fobs f join public.employees e on e.id = f.employee_id
  where f.active and e.active and f.fob_number = v_fob
  limit 1;
  if v_emp.id is null then
    raise exception 'This FOB is not registered to anyone' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('time_punches:' || v_emp.id::text));
  select state into v_state from public.punch_state(v_emp.id);

  if (p_kind = 'clock_in'    and v_state <> 'off')
  or (p_kind = 'break_start' and v_state = 'break')
  or (p_kind = 'break_end'   and v_state <> 'break')
  or (p_kind = 'clock_out'   and v_state = 'off') then
    raise exception '%', case
      when p_kind = 'clock_in'    and v_state = 'break' then 'On a break: end it first'
      when p_kind = 'clock_in'    then 'Already clocked in'
      when p_kind = 'break_start' then 'Already on a break'
      when p_kind = 'break_end'   then 'Not on a break'
      else 'Not clocked in'
    end using errcode = 'P0001';
  end if;

  if p_kind = 'clock_out' and v_state = 'break' then
    insert into public.time_punches (employee_id, kind, punched_at, source, fob_number, device)
    values (v_emp.id, 'break_end', v_now, 'auto', v_fob, left(p_device, 80));
    v_now := v_now + interval '1 millisecond';
  end if;
  insert into public.time_punches (employee_id, kind, punched_at, source, fob_number, device)
  values (v_emp.id, p_kind, v_now, 'kiosk', v_fob, left(p_device, 80));

  return (
    select jsonb_build_object('employee_id', v_emp.id, 'full_name', v_emp.full_name, 'kind', p_kind, 'punched_at', v_now,
                              'allowance_min', a.allowance_min, 'used_min', public.break_used_minutes(v_emp.id, a.shift_start),
                              'breaks', public.break_count(v_emp.id, a.shift_start))
    from public.break_allowance(v_emp.id) a
  );
end;
$$;

revoke all on function public.kiosk_whois(text) from public, anon;
revoke all on function public.kiosk_punch(text, text, text) from public, anon;
grant execute on function public.kiosk_whois(text) to authenticated;
grant execute on function public.kiosk_punch(text, text, text) to authenticated;

notify pgrst, 'reload schema';
