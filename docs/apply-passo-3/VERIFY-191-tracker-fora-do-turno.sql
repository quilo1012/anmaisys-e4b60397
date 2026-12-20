-- VERIFY 191 — só lê. Cada linha deve dizer true.
select 'outside_shift kind allowed' as what, pg_get_constraintdef((select oid from pg_constraint where conname = 'break_compliance_occurrences_kind_check')) like '%outside_shift%' as ok
union all select 'reclassified action allowed', pg_get_constraintdef((select oid from pg_constraint where conname = 'break_compliance_audit_action_check')) like '%reclassified%'
union all select 'rows has outside_end', exists (select 1 from pg_proc where proname = 'break_compliance_rows' and pg_get_function_result(oid) like '%outside_end%')
union all select 'by_employee has break_occurrences', exists (select 1 from pg_proc where proname = 'break_compliance_by_employee' and pg_get_function_result(oid) like '%break_occurrences%')
union all select 'by_employee callable', has_function_privilege('authenticated', 'public.break_compliance_by_employee(date,date,uuid)', 'execute')
union all select 'internals closed', not has_function_privilege('authenticated', 'public.break_compliance_rows(date,date,uuid)', 'execute')
union all select 'no near_shift_end after the end', not exists (select 1 from public.break_compliance_occurrences where kind = 'near_shift_end' and (latest ->> 'break_start')::timestamptz >= effective_end)
union all select 'keep-original trigger back on', exists (select 1 from pg_trigger where tgname = 'break_compliance_occurrences_keep_original' and tgenabled = 'O');
