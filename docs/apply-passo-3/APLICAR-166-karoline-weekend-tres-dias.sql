-- BLOCO 166
-- APLICAR NO SQL EDITOR DO PROJETO AN Maintenance.
-- Karoline Goncalves (E081): Weekend de sexta a domingo, desde 04/12/2026.
-- Não muda a escala Fri–Mon dos outros funcionários.
-- Pode ser repetido com segurança. Não altera overtime ligado a um pedido confirmado.

-- Karoline's Weekend contract is three days, not the factory's four-day Fri–Mon crew.
-- Leave entitlement is unknown, so it stays NULL rather than becoming a payroll guess.
INSERT INTO public.shift_patterns
  (name, days, starts_at, ends_at, break_minutes, active, annual_leave_days, leave_includes_bank_holidays)
SELECT 'Fri–Sun days', ARRAY[5,6,7]::smallint[], '06:00', '18:00', 60, true, NULL, true
WHERE NOT EXISTS (SELECT 1 FROM public.shift_patterns WHERE name = 'Fri–Sun days');

DO $$
DECLARE
  v_employee uuid;
  v_pattern uuid;
  v_old_group text;
  v_old_pattern uuid;
BEGIN
  SELECT id INTO v_employee
  FROM public.employees
  WHERE employee_ref = 'E081'
    AND lower(full_name) = 'karoline goncalves'
  LIMIT 1;

  IF v_employee IS NULL THEN
    RAISE EXCEPTION 'Karoline Goncalves (E081) was not found; no employee or board row was changed';
  END IF;

  SELECT id INTO v_pattern FROM public.shift_patterns WHERE name = 'Fri–Sun days';
  SELECT shift_group, shift_pattern_id INTO v_old_group, v_old_pattern
  FROM public.employees WHERE id = v_employee;

  -- If this database has no earlier position for her, retain the old one from the
  -- employee-list opening date. Existing dated history is never overwritten.
  INSERT INTO public.employee_shift_history
    (employee_id, shift_group, shift_pattern_id, effective_from, note)
  SELECT v_employee, v_old_group, v_old_pattern, DATE '2026-08-01',
         'Position held before the three-day weekend change'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.employee_shift_history
    WHERE employee_id = v_employee AND effective_from < DATE '2026-12-04'
  )
  ON CONFLICT (employee_id, effective_from) DO NOTHING;

  INSERT INTO public.employee_shift_history
    (employee_id, shift_group, shift_pattern_id, effective_from, note)
  VALUES (
    v_employee, 'Weekend', v_pattern, DATE '2026-12-04',
    'Three-day Weekend rota: Friday, Saturday and Sunday'
  )
  ON CONFLICT (employee_id, effective_from) DO UPDATE
  SET shift_group = EXCLUDED.shift_group,
      shift_pattern_id = EXCLUDED.shift_pattern_id,
      note = EXCLUDED.note;

  UPDATE public.employees
  SET shift_group = 'Weekend', shift_pattern_id = v_pattern
  WHERE id = v_employee;

  -- Recalculate only ordinary/board-only working rows from the effective date.
  -- Ask-owned overtime is a separate booking and stays exactly as it was.
  UPDATE public.daily_allocations a
  SET status = CASE
    WHEN a.shift = 'Day' AND EXTRACT(ISODOW FROM a.on_date)::smallint = ANY(ARRAY[5,6,7]::smallint[])
      THEN 'assigned'
    ELSE 'overtime'
  END
  WHERE a.employee_id = v_employee
    AND a.on_date >= DATE '2026-12-04'
    AND a.status IN ('assigned', 'overtime')
    AND a.overtime_request_id IS NULL;
END $$;
