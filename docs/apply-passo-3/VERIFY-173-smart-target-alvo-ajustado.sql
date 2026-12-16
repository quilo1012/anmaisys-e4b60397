-- VERIFY 173 — só lê.
select 'smart_target_shift_review existe' as verificacao,
       case when to_regprocedure('public.smart_target_shift_review(date,text)') is not null then 'ok' else 'FALTA' end as estado
union all
select 'só para utilizadores autenticados',
       case when has_function_privilege('authenticated', 'public.smart_target_shift_review(date,text)', 'execute')
             and not has_function_privilege('anon', 'public.smart_target_shift_review(date,text)', 'execute')
            then 'ok' else 'ERRADO' end;
