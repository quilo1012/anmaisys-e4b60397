-- VERIFY 193 — só lê. Cada linha deve dizer true.
select 'tracker indexes' as what, (select count(*) from pg_indexes where schemaname = 'public' and indexname in ('break_compliance_occurrences_break', 'break_compliance_occurrences_shift', 'break_registration_corrections_occurrence')) = 3 as ok
union all select 'no deciding on your own break', pg_get_functiondef('public.break_occurrence_decide(uuid,text,text,timestamptz,timestamptz)'::regprocedure) like '%You cannot decide on your own break occurrence%'
union all select 'decide still needs breaks.review', pg_get_functiondef('public.break_occurrence_decide(uuid,text,text,timestamptz,timestamptz)'::regprocedure) like '%can_review_breaks(auth.uid())%'
union all select 'anon refused', not has_function_privilege('anon', 'public.break_occurrence_decide(uuid,text,text,timestamptz,timestamptz)', 'execute');
