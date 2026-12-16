-- VERIFY 172 — só lê. Tudo 'ok'.
select 'cron smart-target-ahead às 07:15/19:15' as verificacao,
       case when exists (select 1 from cron.job where jobname = 'smart-target-ahead'
                          and schedule = '15,35 6,7,18,19 * * *' and active
                          and command like '%apblxaaktftinstoidvp.supabase.co/functions/v1/smart-target-ahead%')
            then 'ok' else 'FALTA' end as estado
union all
select 'cron smart-target-midshift continua',
       case when exists (select 1 from cron.job where jobname = 'smart-target-midshift' and active) then 'ok' else 'FALTA' end;

-- Depois das 07:35 (ou 19:35): o alvo de hoje e a hora a que ficou feito.
select session_date, shift, line, expected_total, status, frozen_at, source
  from public.smart_target_forecasts
 where session_date >= current_date - 1
 order by session_date desc, shift, line;
