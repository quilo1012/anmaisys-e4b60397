-- Verificação do BLOCO 196. Só lê. Esperado: todas as linhas true.
select 'not_on_board kind allowed' as what, pg_get_constraintdef((select oid from pg_constraint where conname = 'break_compliance_occurrences_kind_check')) like '%not_on_board%' as ok
union all select 'outside_shift still allowed (191)', pg_get_constraintdef((select oid from pg_constraint where conname = 'break_compliance_occurrences_kind_check')) like '%outside_shift%'
union all select 'scan raises not_on_board', pg_get_functiondef('public.break_compliance_scan(integer)'::regprocedure) like '%not_on_board%'
union all select 'kiosk can ask the board', has_function_privilege('authenticated', 'public.kiosk_board_check(text)', 'execute')
union all select 'anon cannot', not has_function_privilege('anon', 'public.kiosk_board_check(text)', 'execute')
union all select 'board_status_on closed', not has_function_privilege('authenticated', 'public.board_status_on(uuid,date)', 'execute');
