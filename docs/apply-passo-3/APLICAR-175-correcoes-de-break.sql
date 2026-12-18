-- APLICAR 175 — o admin corrige os registos de break de um funcionário (decidido 18/12/2026).
--
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp) no painel do
-- Supabase. Precisa do BLOCO 174 aplicado antes. Depois, correr VERIFY-175.

-- ================================================================
-- BLOCO 175
-- 20261218230000_breaks_admin_corrections.sql
-- ================================================================
-- Clock & breaks: the admin corrects a person's punches (BLOCO 175).
-- Safe to paste again: the column is IF NOT EXISTS, the constraint is dropped and re-added, the function replaced.

-- Clock & breaks: the admin corrects a person's punches (BLOCO 175).
--
-- Decided 18/12/2026: whoever manages breaks has control over each employee's record —
-- end a break somebody forgot to end, add a punch the kiosk missed — and every such
-- punch says it came from an admin, who, and why. Nothing is overwritten: a wrong punch
-- is still removed as before (time_punches_delete), and a correction is a new row.
--
-- Still a record of its own: nothing here reads or writes daily_allocations or
-- attendance_days.

alter table public.time_punches add column if not exists note text;

do $$ begin
  alter table public.time_punches drop constraint if exists time_punches_source_check;
  alter table public.time_punches
    add constraint time_punches_source_check check (source in ('kiosk', 'auto', 'admin'));
end $$;

create or replace function public.breaks_admin_punch(p_employee uuid, p_kind text, p_at timestamptz, p_note text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.can_manage_breaks(auth.uid()) then
    raise exception 'Not allowed to correct breaks' using errcode = '42501';
  end if;
  if p_kind not in ('clock_in', 'break_start', 'break_end', 'clock_out') then
    raise exception 'Unknown punch: %', p_kind using errcode = '22023';
  end if;
  if p_at is null or p_at > now() + interval '5 minutes' or p_at < now() - interval '31 days' then
    raise exception 'The time must be within the last 31 days and not in the future' using errcode = '22023';
  end if;
  if coalesce(btrim(p_note), '') = '' then
    raise exception 'Say why: a correction needs a reason' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employees where id = p_employee) then
    raise exception 'No such employee' using errcode = 'P0002';
  end if;
  insert into public.time_punches (employee_id, kind, punched_at, source, device, note)
  values (p_employee, p_kind, p_at, 'admin', 'admin', left(btrim(p_note), 300))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'kind', p_kind, 'punched_at', p_at);
end;
$$;

revoke all on function public.breaks_admin_punch(uuid, text, timestamptz, text) from public, anon;
grant execute on function public.breaks_admin_punch(uuid, text, timestamptz, text) to authenticated;

notify pgrst, 'reload schema';
