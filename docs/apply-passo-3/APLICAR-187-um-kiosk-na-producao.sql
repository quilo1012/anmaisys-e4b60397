-- BLOCO 187 — Um tablet dentro da produção inicia e termina o break (estação Breaks · Production).
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.

-- ================================================================
-- BLOCO 187
-- 20261219200000_one_production_kiosk_starts_and_ends.sql
-- ================================================================
-- One tablet inside production starts and ends breaks (BLOCO 187), 19/12/2026.
--
-- Owner's decision: the break kiosk moves inside production, by a camera. One tablet,
-- station "breaks" (Breaks · Production): a pass starts a break for someone working and
-- ends it for someone on one. The walk to the kitchen (about 5 min) and back, hand
-- washing, coat, hairnet and beard cover all fall inside the break, which is what the
-- 5 min of tolerance per break is for (BLOCO 186, `breakRule.ts`).
--
-- 1. `kiosk_login_station` and `breaks_set_kiosk_login_station` take "breaks".
-- 2. BLOCO 184's rule — a break ends only at a production kiosk — counts "breaks" as one.
-- 3. A break is not ended within 2 minutes of its start: a FOB passed twice by mistake
--    would otherwise end it at once. Clocking out still closes a break at any time, and
--    a supervisor can still correct any punch.
-- `kiosk_punch` is BLOCO 186's with those two changes.

alter table public.kiosk_login_station drop constraint if exists kiosk_login_station_station_check;
alter table public.kiosk_login_station
  add constraint kiosk_login_station_station_check check (station in ('break_start', 'break_end', 'breaks'));

create or replace function public.breaks_set_kiosk_login_station(p_user uuid, p_station text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.can_manage_breaks(auth.uid()) then
    raise exception 'Only whoever manages breaks sets a kiosk station' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_roles where user_id = p_user and role = 'kiosk'::app_role) then
    raise exception 'Only a kiosk login has a station' using errcode = '22023';
  end if;
  if p_station is null then
    delete from public.kiosk_login_station where user_id = p_user;
    return;
  end if;
  if p_station not in ('break_start', 'break_end', 'breaks') then
    raise exception 'Unknown station: %', p_station using errcode = '22023';
  end if;
  insert into public.kiosk_login_station (user_id, station, updated_at, updated_by)
  values (p_user, p_station, now(), auth.uid())
  on conflict (user_id) do update
    set station = excluded.station, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
end;
$$;

revoke all on function public.breaks_set_kiosk_login_station(uuid, text) from public, anon;
grant execute on function public.breaks_set_kiosk_login_station(uuid, text) to authenticated;

create or replace function public.kiosk_punch(p_fob text, p_kind text, p_device text default null::text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_emp record;
  v_state text;
  v_since timestamptz;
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
  -- BLOCO 187: "Breaks · Production" is a production kiosk too (it starts and ends).
  if p_kind = 'break_end'
     and exists (select 1 from public.kiosk_login_station where station in ('break_end', 'breaks'))
     and coalesce(public.my_kiosk_station(), '') not in ('break_end', 'breaks') then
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
  select state, since into v_state, v_since from public.punch_state(v_emp.id);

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

  -- BLOCO 187: a FOB passed again moments after a break started never ends it.
  if p_kind = 'break_end' and v_since is not null and v_now - v_since < interval '2 minutes' then
    raise exception 'Your break started at %. Pass again after 2 minutes to end it.',
      to_char(v_since at time zone 'Europe/London', 'HH24:MI') using errcode = 'P0001';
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

revoke all on function public.kiosk_punch(text, text, text) from public, anon;
grant execute on function public.kiosk_punch(text, text, text) to authenticated;

notify pgrst, 'reload schema';
