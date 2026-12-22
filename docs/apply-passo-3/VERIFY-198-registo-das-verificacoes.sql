-- VERIFY 198 — só lê. Cada linha deve dizer true (a última, 5 minutos depois de aplicar).
select 'run log table' as what, to_regclass('public.break_compliance_runs') is not null as ok
union all select 'RLS on the run log', (select relrowsecurity from pg_class where oid = 'public.break_compliance_runs'::regclass)
union all select 'run takes a lock', pg_get_functiondef('public.break_compliance_run()'::regprocedure) like '%pg_try_advisory_xact_lock%'
union all select 'run is server-only', not has_function_privilege('authenticated', 'public.break_compliance_run()', 'execute')
union all select 'cron runs the loop', exists (select 1 from cron.job where jobname = 'break-compliance-scan' and command like '%break_compliance_run()%')
union all select 'a run in the last 10 minutes, without errors', exists (select 1 from public.break_compliance_runs where not skipped and started_at > now() - interval '10 minutes' and errors = '[]'::jsonb);
