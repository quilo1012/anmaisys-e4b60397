-- BLOCO 189 — O User ID do TimeMoto passa a ser o número do funcionário.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do 188. Depois disto, os IDs entram com DADOS-timemoto-ids-2026-12-19.sql.

-- ================================================================
-- BLOCO 189
-- 20261219230000_timemoto_id_is_the_number.sql
-- ================================================================
-- The TimeMoto user ID is the employee number (BLOCO 189), 19/12/2026.
--
-- Owner's decision: one number per person across the whole system, and it is the
-- TimeMoto user ID. The "E001" numbers go: `employees.employee_ref` (the Number column,
-- the ID people sign in with) becomes the TimeMoto user ID for everybody who has one.
--
-- 1. `previous_employee_ref`: the number somebody had before, kept so the change can
--    be traced and so `employee-signin` still lets them in with it while they learn
--    the new one. Set once, by the trigger below; never typed.
-- 2. A trigger keeps `employee_ref` equal to `timemoto_user_id` whenever the TimeMoto
--    ID is set: on a new record, on the Clock & breaks screen, on the import. A record
--    with no TimeMoto ID keeps whatever number it has.
-- 3. `attendance_fill_timemoto_ids`: the TimeMoto import fills in the IDs it reads,
--    for people who have none yet. It never overwrites an ID and never gives one ID
--    to two live people; anything it skips comes back with the reason.
--
-- Data: the IDs themselves are written separately, from the TimeMoto user list
-- (docs/apply-passo-3/DADOS-timemoto-ids-2026-12-19.sql), once this is in.

alter table public.employees
  add column if not exists previous_employee_ref text;

comment on column public.employees.previous_employee_ref is
  'The employee number this person had before the TimeMoto user ID became the number '
  '(BLOCO 189, 19/12/2026). Kept for tracing, and still accepted at sign-in.';

create index if not exists employees_previous_ref_norm
  on public.employees (upper(btrim(previous_employee_ref)))
  where previous_employee_ref is not null;

create or replace function public.employee_number_follows_timemoto()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_id text := nullif(btrim(coalesce(new.timemoto_user_id, '')), '');
  v_old text := nullif(btrim(coalesce(new.employee_ref, '')), '');
begin
  new.timemoto_user_id := v_id;
  if v_id is null then
    return new;
  end if;
  if v_old is distinct from v_id then
    if v_old is not null and new.previous_employee_ref is null then
      new.previous_employee_ref := v_old;
    end if;
    new.employee_ref := v_id;
  end if;
  return new;
end;
$$;

revoke all on function public.employee_number_follows_timemoto() from public, anon, authenticated;

drop trigger if exists employees_number_follows_timemoto on public.employees;
create trigger employees_number_follows_timemoto
  before insert or update of timemoto_user_id, employee_ref on public.employees
  for each row execute function public.employee_number_follows_timemoto();

-- The import's way in. `p_pairs`: [{"employee_id": "...", "timemoto_id": "62"}, ...].
create or replace function public.attendance_fill_timemoto_ids(p_pairs jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pair jsonb;
  v_emp uuid;
  v_id text;
  v_set int := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_current text;
begin
  if not public.has_action(auth.uid(), 'workforce.manage', array['admin']::public.app_role[]) then
    raise exception 'Only whoever imports the TimeMoto timesheet fills in TimeMoto IDs' using errcode = '42501';
  end if;
  if jsonb_typeof(p_pairs) is distinct from 'array' then
    raise exception 'Expected a list of employee and TimeMoto ID pairs' using errcode = '22023';
  end if;

  for v_pair in select * from jsonb_array_elements(p_pairs) loop
    v_emp := nullif(v_pair->>'employee_id', '')::uuid;
    v_id := nullif(btrim(coalesce(v_pair->>'timemoto_id', '')), '');
    if v_emp is null or v_id is null or v_id !~ '^[0-9A-Za-z-]{1,20}$' then
      v_skipped := v_skipped || jsonb_build_object('employee_id', v_emp, 'timemoto_id', v_id, 'reason', 'unreadable');
      continue;
    end if;
    select nullif(btrim(coalesce(timemoto_user_id, '')), '') into v_current
      from public.employees where id = v_emp and active;
    if not found then
      v_skipped := v_skipped || jsonb_build_object('employee_id', v_emp, 'timemoto_id', v_id, 'reason', 'not an active employee');
      continue;
    end if;
    if v_current is not null then
      if public.fob_norm(v_current) <> public.fob_norm(v_id) then
        v_skipped := v_skipped || jsonb_build_object('employee_id', v_emp, 'timemoto_id', v_id, 'reason', 'has another TimeMoto ID', 'current', v_current);
      end if;
      continue;
    end if;
    if exists (
      select 1 from public.employees o
      where o.id <> v_emp and o.active
        and o.timemoto_user_id is not null and public.fob_norm(o.timemoto_user_id) = public.fob_norm(v_id)
    ) then
      v_skipped := v_skipped || jsonb_build_object('employee_id', v_emp, 'timemoto_id', v_id, 'reason', 'ID belongs to someone else');
      continue;
    end if;
    update public.employees set timemoto_user_id = v_id where id = v_emp;
    v_set := v_set + 1;
  end loop;

  return jsonb_build_object('set', v_set, 'skipped', v_skipped);
end;
$$;

revoke all on function public.attendance_fill_timemoto_ids(jsonb) from public, anon;
grant execute on function public.attendance_fill_timemoto_ids(jsonb) to authenticated;

notify pgrst, 'reload schema';
