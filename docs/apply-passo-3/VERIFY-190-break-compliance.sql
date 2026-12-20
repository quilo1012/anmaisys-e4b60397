-- VERIFY 190 — só lê. Cada linha deve dizer true.
select 'settings columns' as what, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'punch_settings'
  and column_name in ('near_shift_end_min', 'recurring_threshold', 'recurring_period_days', 'clock_punches_enabled')) = 4 as ok
union all select 'defaults 10 / 3 / 30, clock off', exists (select 1 from public.punch_settings where id and near_shift_end_min = 10 and recurring_threshold = 3 and recurring_period_days = 30 and not clock_punches_enabled)
union all select 'allowance untouched (75)', exists (select 1 from public.punch_settings where id and long_shift_break_min = 75)
union all select 'occurrences table', to_regclass('public.break_compliance_occurrences') is not null
union all select 'corrections table', to_regclass('public.break_registration_corrections') is not null
union all select 'audit table', to_regclass('public.break_compliance_audit') is not null
union all select 'RLS on all three', (select bool_and(relrowsecurity) from pg_class where oid in ('public.break_compliance_occurrences'::regclass, 'public.break_registration_corrections'::regclass, 'public.break_compliance_audit'::regclass))
union all select 'audit is append-only', exists (select 1 from pg_trigger where tgname = 'break_compliance_audit_append_only')
union all select 'occurrences never deleted', exists (select 1 from pg_trigger where tgname = 'break_compliance_occurrences_never_deleted')
union all select 'removed punches are kept', exists (select 1 from pg_trigger where tgname = 'time_punches_removed_are_kept')
union all select 'settings changes audited', exists (select 1 from pg_trigger where tgname = 'punch_settings_changes_are_audited')
union all select 'clock switch', exists (select 1 from pg_trigger where tgname = 'time_punches_clock_switch')
union all select 'scan callable', has_function_privilege('authenticated', 'public.break_compliance_scan(integer)', 'execute')
union all select 'anon refused scan', not has_function_privilege('anon', 'public.break_compliance_scan(integer)', 'execute')
union all select 'decide callable', has_function_privilege('authenticated', 'public.break_occurrence_decide(uuid,text,text,timestamptz,timestamptz)', 'execute')
union all select 'internals closed', not has_function_privilege('authenticated', 'public.break_compliance_rows(date,date,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.break_shift_for(uuid,timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.break_pairs(timestamptz,timestamptz,uuid)', 'execute')
union all select 'monitor scheduled', exists (select 1 from cron.job where jobname = 'break-compliance-scan')
union all select 'punches untouched', (select count(*) from public.time_punches) >= 8;
