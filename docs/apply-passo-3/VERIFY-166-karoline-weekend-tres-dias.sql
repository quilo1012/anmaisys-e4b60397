-- VERIFICAR NO AN Maintenance DEPOIS DE APLICAR-166.
-- Esperado: Fri–Sun days = {5,6,7}; Karoline = Weekend; mudança = 2026-12-04.
SELECT p.name, p.days, e.employee_ref, e.full_name, e.shift_group,
       h.effective_from, h.note
FROM public.employees e
JOIN public.shift_patterns p ON p.id = e.shift_pattern_id
LEFT JOIN public.employee_shift_history h
  ON h.employee_id = e.id AND h.effective_from = DATE '2026-12-04'
WHERE e.employee_ref = 'E081';

-- Esperado para 04, 05 e 06/12 no Day: assigned, quando existir alocação.
-- Linhas ligadas a pedidos de overtime não foram alteradas pelo APLICAR-166.
SELECT a.on_date, a.shift, a.status, a.overtime_request_id
FROM public.daily_allocations a
JOIN public.employees e ON e.id = a.employee_id
WHERE e.employee_ref = 'E081'
  AND a.on_date BETWEEN DATE '2026-12-04' AND DATE '2026-12-07'
ORDER BY a.on_date, a.shift;
