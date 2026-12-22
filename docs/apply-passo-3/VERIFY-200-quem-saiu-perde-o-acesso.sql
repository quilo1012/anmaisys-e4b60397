-- VERIFY 200 — só lê. As primeiras linhas devem dizer true; a última lista quem saiu e ainda entra.
select 'revocations table' as what, (to_regclass('public.login_revocations') is not null)::text as result
union all select 'employee trigger', exists (select 1 from pg_trigger where tgname = 'employee_login_follows_status')::text
union all select 'profile trigger', exists (select 1 from pg_trigger where tgname = 'profile_login_follows_flag')::text
union all select 'DM trigger', exists (select 1 from pg_trigger where tgname = 'direct_message_needs_active_logins')::text
union all select 'API hook on authenticator', exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator' and 'pgrst.db_pre_request=public.reject_disabled_logins' = any (s.setconfig))::text
union all select 'chat_may_start checks logins', (pg_get_functiondef('public.chat_may_start(uuid,uuid)'::regprocedure) like '%login_is_active%')::text
union all select 'leavers who can still sign in (should be empty after 200b)',
  coalesce((select string_agg(e.full_name, ', ') from public.employees e
             where not e.active and e.user_id is not null and public.login_is_active(e.user_id)), '(none)');
