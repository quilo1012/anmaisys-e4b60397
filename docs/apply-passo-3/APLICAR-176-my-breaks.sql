-- BLOCO 176 — My breaks: o funcionário vê o próprio break.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Já aplicado em produção em 19/12/2026 pelo Supabase MCP; colar de novo é seguro.

-- ================================================================
-- BLOCO 176
-- 20261219050000_my_break_status.sql
-- ================================================================
-- My breaks (BLOCO 176): an employee sees their own break, and nobody else's.
--
-- The Clock & Breaks panel is for supervisors (`breaks.view`): it lists everybody who is
-- on a break. An employee needs one line — am I on a break, since when, how much of the
-- shift's allowance is used and how much is left — and must not get the list.
--
-- So this is not a permission on the matrix: it is a function that answers for the
-- caller's own employee record (`my_employee_id()`) and takes no argument, so there is
-- nothing to point at somebody else. It reads through the same rules as the kiosk
-- (`punch_state`, `break_allowance`, `break_used_minutes`), so the card and the kiosk
-- always say the same thing.

create or replace function public.my_break_status()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_emp uuid := public.my_employee_id();
  v_state record;
  v_allow record;
  v_breaks integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if v_emp is null then return null; end if;
  select * into v_state from public.punch_state(v_emp);
  select * into v_allow from public.break_allowance(v_emp);
  select count(*)::integer into v_breaks
  from public.time_punches
  where employee_id = v_emp and kind = 'break_start' and punched_at >= v_allow.shift_start;
  return jsonb_build_object(
    'employee_id', v_emp,
    'state', v_state.state,
    'since', v_state.since,
    'allowance_min', v_allow.allowance_min,
    'used_min', public.break_used_minutes(v_emp, v_allow.shift_start),
    'breaks', v_breaks,
    'shift_start', v_allow.shift_start,
    'has_rota', v_allow.has_rota);
end;
$$;

revoke all on function public.my_break_status() from public;
revoke all on function public.my_break_status() from anon;
grant execute on function public.my_break_status() to authenticated;

notify pgrst, 'reload schema';
