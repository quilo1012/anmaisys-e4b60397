-- VERIFY 175 — só lê. Cada linha deve dizer true.
select 'note column' as what, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'time_punches' and column_name = 'note') as ok
union all select 'admin source allowed', pg_get_constraintdef((select oid from pg_constraint where conname = 'time_punches_source_check')) like '%admin%'
union all select 'breaks_admin_punch', to_regprocedure('public.breaks_admin_punch(uuid,text,timestamptz,text)') is not null
union all select 'anon refused', not has_function_privilege('anon', 'public.breaks_admin_punch(uuid,text,timestamptz,text)', 'execute')
union all select 'breaks_report', to_regprocedure('public.breaks_report(date,date,uuid)') is not null;
