-- Verificação do BLOCO 202. Só lê. Esperado: todas as linhas true.
select 'kiosk can ask the shift' as what, has_function_privilege('authenticated', 'public.kiosk_shift_check(text)', 'execute') as ok
union all select 'anon cannot', not has_function_privilege('anon', 'public.kiosk_shift_check(text)', 'execute')
union all select 'same shift end as the monitor', pg_get_functiondef('public.kiosk_shift_check(text)'::regprocedure) like '%break_shift_for%'
union all select 'read only', (select provolatile = 's' from pg_proc where oid = 'public.kiosk_shift_check(text)'::regprocedure);
