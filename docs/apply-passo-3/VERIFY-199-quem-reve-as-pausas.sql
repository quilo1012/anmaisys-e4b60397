-- VERIFY 199 — só lê. Cada linha deve dizer true.
select 'reviewers column' as what, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'punch_settings' and column_name = 'break_reviewers') as ok
union all select 'review follows the list', pg_get_functiondef('public.can_review_breaks(uuid)'::regprocedure) like '%break_reviewers%'
union all select 'candidates for managers only', pg_get_functiondef('public.break_reviewer_candidates()'::regprocedure) like '%can_manage_breaks(auth.uid())%'
union all select 'anon refused', not has_function_privilege('anon', 'public.break_reviewer_candidates()', 'execute')
union all select 'who reviews now (names)', (select string_agg(coalesce(p.name, ur.user_id::text), ', ' order by p.name) from (select distinct user_id from public.user_roles) ur left join public.profiles p on p.id = ur.user_id where public.can_review_breaks(ur.user_id)) is not null;
