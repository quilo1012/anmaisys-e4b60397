-- BLOCO 202 — O quiosque sabe quando o turno acabou e pergunta antes de começar um break.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Só cria uma função de leitura. A ordem não importa: sem este bloco o quiosque faz o de hoje.

-- ================================================================
-- BLOCO 202
-- 20261222190000_kiosk_shift_check.sql
-- ================================================================
-- The kiosk knows when a shift has ended (BLOCO 202), 22/12/2026.
--
-- Owner, 22/12/2026: Ivan works 06:00 to 18:00, passed his FOB at 18:36 on his way home,
-- and the kiosk started a break. With clock in / clock out off (TimeMoto is the clock), a
-- pass by somebody not on a break always meant "start break"; it never asked the shift.
--
-- kiosk_shift_check(p_fob) tells the kiosk whether the person's shift has already ended,
-- read from break_shift_for, so the kiosk and the compliance monitor use the same end:
-- the rota, extended by an overtime ask they accepted. The kiosk then asks before it
-- starts a break. A break is still never blocked (BLOCO 190): "Start break" is on that
-- screen, and kiosk_punch is not changed.
--
-- after_end is false when there is no rota and no board row (basis 'default'): the shift
-- is then only a guess from the hour, and nobody is told their shift ended on a guess.
--
-- Read only: no table, punch or setting is changed. Before this block is applied the
-- kiosk's call fails and a pass does what it does today.

create or replace function public.kiosk_shift_check(p_fob text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_emp uuid;
  v_sh  record;
begin
  if not public.can_punch_kiosk(auth.uid()) then
    raise exception 'This login cannot use the break kiosk' using errcode = '42501';
  end if;
  select k.id into v_emp from public.kiosk_person(p_fob) k;
  if v_emp is null then
    return null;
  end if;
  select s.effective_end, s.basis into v_sh from public.break_shift_for(v_emp, now()) s;
  return jsonb_build_object(
    'shift_end', v_sh.effective_end,
    'after_end', coalesce(v_sh.basis <> 'default' and now() >= v_sh.effective_end, false));
end;
$$;

revoke all on function public.kiosk_shift_check(text) from public, anon;
grant execute on function public.kiosk_shift_check(text) to authenticated;

notify pgrst, 'reload schema';
