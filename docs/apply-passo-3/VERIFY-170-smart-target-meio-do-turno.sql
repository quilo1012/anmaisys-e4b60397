-- VERIFY 170 — só lê. Correr no SQL Editor do AN Maintenance depois do APLICAR-170.
-- Parte 1: tudo deve dizer 'ok'.
select 'tabela smart_target_revisions' as verificacao,
       case when to_regclass('public.smart_target_revisions') is not null then 'ok' else 'FALTA' end as estado
union all
select 'RLS ligada nas revisões',
       case when (select relrowsecurity from pg_class where oid = 'public.smart_target_revisions'::regclass) then 'ok' else 'FALTA' end
union all
select 'save_smart_target_revisions só para o servidor',
       case when has_function_privilege('service_role', 'public.save_smart_target_revisions(date,text,jsonb)', 'execute')
             and not has_function_privilege('authenticated', 'public.save_smart_target_revisions(date,text,jsonb)', 'execute')
            then 'ok' else 'ERRADO' end
union all
select 'smart_target_line_targets devolve a revisão',
       case when exists (select 1 from pg_proc where proname = 'smart_target_line_targets'
                          and pg_get_function_result(oid) like '%revised_total%') then 'ok' else 'FALTA' end
union all
select 'cron smart-target-midshift',
       case when exists (select 1 from cron.job where jobname = 'smart-target-midshift'
                          and schedule = '0,20 0,11,12,23 * * *' and active
                          and command like '%apblxaaktftinstoidvp.supabase.co/functions/v1/smart-target-ahead%')
            then 'ok' else 'FALTA' end
union all
select 'cron smart-target-ahead continua',
       case when exists (select 1 from cron.job where jobname = 'smart-target-ahead' and active) then 'ok' else 'FALTA' end;

-- Parte 2: depois das 12:20 (ou 00:20), o que ficou gravado, ao lado do alvo das 05:30.
select f.session_date, f.shift, f.line,
       f.expected_total as alvo_antes_do_turno,
       r.expected_total as alvo_revisto,
       r.revised_at, r.notes
  from public.smart_target_forecasts f
  left join public.smart_target_revisions r
    on r.session_date = f.session_date and r.shift = f.shift and r.line = f.line
 where f.session_date >= current_date - 1
 order by f.session_date desc, f.shift, f.line;

-- O que o cron respondeu nas últimas corridas (a função escreve a resposta em net._http_response).
select id, status_code, left(content, 300) as resposta, created
  from net._http_response
 where content like '%midshift%'
 order by created desc
 limit 6;
