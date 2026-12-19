-- BLOCO 184 — O fim do break só no quiosque da produção.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.

-- ================================================================
-- BLOCO 184
-- 20261219130000_a_break_ends_at_the_production_kiosk.sql
-- ================================================================
-- A break ends only at the production kiosk (BLOCO 184, owner's decision 19/12/2026).
--
-- Each kiosk login (role `kiosk`, BLOCO 179) can be given its station here, on the
-- server, instead of only on the tablet: the reception login starts breaks, the
-- production login ends them. `kiosk_punch` then refuses a `break_end` from any login
-- that is not a production kiosk — the reception, the full Clock & breaks screen, and a
-- manager or operator using the kiosk page alike — so the end of a break is always the
-- moment the person is back on the floor.
--
-- Two things still end a break elsewhere, on purpose:
--   * clocking out while on a break closes it (source 'auto'), as before;
--   * an admin correction on Clock & breaks (breaks_correct_punch, BLOCO 175).
--
-- Until some login is set to the production station, nobody would be able to end a
-- break at all, so the rule only applies once one is. Create the production kiosk login
-- (Users → New user, role Kiosk), then give it "Break end · Production" on Clock & breaks.

create table if not exists public.kiosk_login_station (
  user_id uuid primary key references auth.users (id) on delete cascade,
  station text not null check (station in ('break_start', 'break_end')),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.kiosk_login_station enable row level security;
revoke all on table public.kiosk_login_station from public;
revoke all on table public.kiosk_login_station from anon;
revoke all on table public.kiosk_login_station from authenticated;
grant select on table public.kiosk_login_station to authenticated;

drop policy if exists kiosk_login_station_read on public.kiosk_login_station;
create policy kiosk_login_station_read on public.kiosk_login_station
  for select to authenticated
  using (user_id = (select auth.uid()) or public.can_manage_breaks((select auth.uid())));

-- The station of the signed-in login, or null when it has none.
create or replace function public.my_kiosk_station()
returns text
language sql stable security definer set search_path = public
as $$
  select station from public.kiosk_login_station where user_id = auth.uid();
$$;

-- Whoever manages breaks sets a kiosk login's station, or clears it (null).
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
  if p_station not in ('break_start', 'break_end') then
    raise exception 'Unknown station: %', p_station using errcode = '22023';
  end if;
  insert into public.kiosk_login_station (user_id, station, updated_at, updated_by)
  values (p_user, p_station, now(), auth.uid())
  on conflict (user_id) do update
    set station = excluded.station, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
end;
$$;

-- The kiosk logins, with their station, for the Clock & breaks card.
create or replace function public.breaks_kiosk_logins()
returns table (user_id uuid, email text, station text)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.can_manage_breaks(auth.uid()) then
    raise exception 'Only whoever manages breaks sees the kiosk logins' using errcode = '42501';
  end if;
  return query
    select ur.user_id, u.email::text, s.station
    from public.user_roles ur
    join auth.users u on u.id = ur.user_id
    left join public.kiosk_login_station s on s.user_id = ur.user_id
    where ur.role = 'kiosk'::app_role
    order by u.email;
end;
$$;

create or replace function public.kiosk_punch(p_fob text, p_kind text, p_device text DEFAULT NULL::text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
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
                              'allowance_min', a.allowance_min, 'used_min', public.break_used_minutes(v_emp.id, a.shift_start))
    from public.break_allowance(v_emp.id) a
  );
end;
$$;

-- The reception login starts breaks.
insert into public.kiosk_login_station (user_id, station)
select ur.user_id, 'break_start'
from public.user_roles ur join auth.users u on u.id = ur.user_id
where ur.role = 'kiosk'::app_role and lower(u.email) = 'kiosk.reception@appliednutrition.uk'
on conflict (user_id) do nothing;

revoke all on function public.my_kiosk_station() from public, anon;
revoke all on function public.breaks_set_kiosk_login_station(uuid, text) from public, anon;
revoke all on function public.breaks_kiosk_logins() from public, anon;
grant execute on function public.my_kiosk_station() to authenticated;
grant execute on function public.breaks_set_kiosk_login_station(uuid, text) to authenticated;
grant execute on function public.breaks_kiosk_logins() to authenticated;

notify pgrst, 'reload schema';
