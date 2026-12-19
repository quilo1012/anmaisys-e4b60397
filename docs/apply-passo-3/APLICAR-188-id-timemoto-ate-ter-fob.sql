-- BLOCO 188 — O ID do TimeMoto vale no quiosque enquanto a pessoa não tiver FOB.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.

-- ================================================================
-- BLOCO 188
-- 20261219210000_timemoto_id_until_a_fob.sql
-- ================================================================
-- The TimeMoto user ID works at the kiosk until the person has a FOB (BLOCO 188), 19/12/2026.
--
-- Owner's decision: each employee is registered with their FOB number and their
-- TimeMoto user ID. Until somebody has a FOB, they type their TimeMoto ID on the kiosk.
-- Once a live FOB is registered to them, the ID stops working at the kiosk: a short ID
-- is easy to type for someone else, a FOB has to be in your hand.
--
-- `employees.timemoto_user_id` already existed and was empty for everybody (the
-- TimeMoto timesheet import matches people by name). Nothing else reads it.
--
-- 1. One live employee per TimeMoto ID, compared the way FOB numbers are (`fob_norm`).
-- 2. `kiosk_person`: whose code this is — a live FOB first, else the TimeMoto ID of an
--    active employee with no live FOB. Internal, closed to the API.
-- 3. `kiosk_whois` / `kiosk_punch` find people through it; otherwise BLOCO 186's and
--    BLOCO 187's, unchanged.
-- 4. `breaks_set_timemoto_id` (whoever manages breaks) and `breaks_timemoto_ids`
--    (whoever sees Clock & breaks), for the FOBs tab.

create unique index if not exists employees_timemoto_id_live_unique
  on public.employees (public.fob_norm(timemoto_user_id))
  where active and timemoto_user_id is not null and btrim(timemoto_user_id) <> '';

create or replace function public.kiosk_person(p_code text)
returns table (id uuid, full_name text)
language sql stable security definer set search_path = public
as $$
  with code as (select public.fob_norm(p_code) as c)
  select x.id, x.full_name from (
    select e.id, e.full_name, 1 as pick
    from public.employee_fobs f join public.employees e on e.id = f.employee_id, code
    where f.active and e.active and f.fob_number = code.c
    union all
    select e.id, e.full_name, 2
    from public.employees e, code
    where e.active
      and e.timemoto_user_id is not null and btrim(e.timemoto_user_id) <> ''
      and public.fob_norm(e.timemoto_user_id) = code.c
      and not exists (select 1 from public.employee_fobs f where f.employee_id = e.id and f.active)
  ) x
  order by x.pick
  limit 1;
$$;

revoke all on function public.kiosk_person(text) from public, anon, authenticated;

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
  -- BLOCO 188: the FOB, or the TimeMoto ID of someone with no FOB yet.
  select k.id, k.full_name into v_emp from public.kiosk_person(p_fob) k;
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
  -- BLOCO 188: the FOB, or the TimeMoto ID of someone with no FOB yet.
  select k.id, k.full_name into v_emp from public.kiosk_person(p_fob) k;
  if v_emp.id is null then
    raise exception 'This FOB or TimeMoto ID is not registered to anyone' using errcode = 'P0002';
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

create or replace function public.breaks_set_timemoto_id(p_employee uuid, p_id text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_id text := nullif(btrim(coalesce(p_id, '')), '');
  v_other text;
begin
  if not public.can_manage_breaks(auth.uid()) then
    raise exception 'Only whoever manages breaks sets a TimeMoto ID' using errcode = '42501';
  end if;
  if not exists (select 1 from public.employees where id = p_employee) then
    raise exception 'No such employee' using errcode = 'P0002';
  end if;
  if v_id is not null then
    if v_id !~ '^[0-9A-Za-z-]{1,20}$' then
      raise exception 'A TimeMoto ID is up to 20 letters or digits' using errcode = '22023';
    end if;
    select e.full_name into v_other from public.employees e
    where e.active and e.id <> p_employee and e.timemoto_user_id is not null
      and public.fob_norm(e.timemoto_user_id) = public.fob_norm(v_id)
    limit 1;
    if v_other is not null then
      raise exception 'TimeMoto ID % already belongs to %', v_id, v_other using errcode = '23505';
    end if;
    if exists (select 1 from public.employee_fobs f where f.active and f.fob_number = public.fob_norm(v_id)) then
      raise exception 'TimeMoto ID % is the number of a live FOB', v_id using errcode = '23505';
    end if;
  end if;
  update public.employees set timemoto_user_id = v_id where id = p_employee;
end;
$$;

create or replace function public.breaks_timemoto_ids()
returns table (employee_id uuid, timemoto_user_id text)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.can_view_breaks(auth.uid()) then
    raise exception 'Not allowed to see clock & breaks' using errcode = '42501';
  end if;
  return query
    select e.id, e.timemoto_user_id from public.employees e
    where e.timemoto_user_id is not null and btrim(e.timemoto_user_id) <> '';
end;
$$;

revoke all on function public.kiosk_whois(text) from public, anon;
revoke all on function public.kiosk_punch(text, text, text) from public, anon;
revoke all on function public.breaks_set_timemoto_id(uuid, text) from public, anon;
revoke all on function public.breaks_timemoto_ids() from public, anon;
grant execute on function public.kiosk_whois(text) to authenticated;
grant execute on function public.kiosk_punch(text, text, text) to authenticated;
grant execute on function public.breaks_set_timemoto_id(uuid, text) to authenticated;
grant execute on function public.breaks_timemoto_ids() to authenticated;

notify pgrst, 'reload schema';
