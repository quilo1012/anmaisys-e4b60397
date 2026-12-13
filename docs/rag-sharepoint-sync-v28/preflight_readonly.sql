-- =============================================================================
-- RAG SharePoint sync v28 - PRE-DEPLOYMENT CHECK (read-only: SELECT only).
-- Run immediately before applying migration_rag_sync_v28.sql. Every row must
-- show ok = true; otherwise stop: production differs from the state that was
-- tested (13 Dec 2026) and the package must be re-validated first.
-- =============================================================================
with checks(name, ok, detail) as (
  -- v28 not applied yet
  select 'v28 objects absent',
         to_regclass('public.rag_sync_leases') is null and to_regclass('public.rag_sync_confirmations') is null
         and not exists (select 1 from information_schema.columns where table_schema='public' and table_name='lines' and column_name='rag_sharepoint_sync')
         and not exists (select 1 from pg_policies where policyname = 'rag_weekly_no_client_delete_integrated'),
         null::text
  union all
  select 'previous merge function present (dropped by v28, restored by rollback)',
         to_regprocedure('public.rag_apply_sharepoint_records(jsonb,date,uuid)') is not null, null
  -- privilege baseline the rollback restores exactly
  union all
  select 'audit_logs: authenticated has SELECT+TRUNCATE only (no INSERT/UPDATE/DELETE)',
         has_table_privilege('authenticated','public.audit_logs','SELECT') and has_table_privilege('authenticated','public.audit_logs','TRUNCATE')
         and not has_table_privilege('authenticated','public.audit_logs','INSERT') and not has_table_privilege('authenticated','public.audit_logs','UPDATE')
         and not has_table_privilege('authenticated','public.audit_logs','DELETE'),
         (select relacl::text from pg_class where oid = 'public.audit_logs'::regclass)
  union all
  select 'audit_logs: anon has no privileges',
         not (has_table_privilege('anon','public.audit_logs','SELECT') or has_table_privilege('anon','public.audit_logs','INSERT')
              or has_table_privilege('anon','public.audit_logs','UPDATE') or has_table_privilege('anon','public.audit_logs','DELETE')
              or has_table_privilege('anon','public.audit_logs','TRUNCATE')), null
  union all
  select 'audit_logs policies unchanged (admin SELECT, admin DELETE only)',
         (select string_agg(policyname || ':' || cmd, ',' order by policyname) from pg_policies where schemaname='public' and tablename='audit_logs')
           = 'Admins can delete audit logs:DELETE,Admins can view audit logs:SELECT',
         (select string_agg(policyname || ':' || cmd, ',' order by policyname) from pg_policies where schemaname='public' and tablename='audit_logs')
  union all
  select 'lines policies unchanged (admin/manager/office_admin manage, authenticated view)',
         (select string_agg(policyname || ':' || cmd, ',' order by policyname) from pg_policies where schemaname='public' and tablename='lines')
           = 'Admins can manage lines:ALL,Authenticated can view lines:SELECT,Managers can manage lines:ALL,office_admin all:ALL',
         (select string_agg(policyname || ':' || cmd, ',' order by policyname) from pg_policies where schemaname='public' and tablename='lines')
  union all
  select 'rag_weekly_entries policies unchanged',
         (select string_agg(policyname || ':' || cmd, ',' order by policyname) from pg_policies where schemaname='public' and tablename='rag_weekly_entries')
           = 'office_admin all:ALL,rag weekly staff manage:ALL,rag_weekly_select_auth:SELECT,rag_weekly_write_managers:ALL',
         (select string_agg(policyname || ':' || cmd, ',' order by policyname) from pg_policies where schemaname='public' and tablename='rag_weekly_entries')
  union all
  select 'rag_weekly_entries triggers unchanged (6)',
         (select string_agg(tgname, ',' order by tgname) from pg_trigger where tgrelid='public.rag_weekly_entries'::regclass and not tgisinternal)
           = 'trg_log_rag_plan_change,trg_rag_actual_is_derived,trg_rag_plan_source_and_smart_fill,trg_rag_weekly_updated_at,trg_resolve_prediction_from_rag,trg_sync_items_target_from_rag',
         (select string_agg(tgname, ',' order by tgname) from pg_trigger where tgrelid='public.rag_weekly_entries'::regclass and not tgisinternal)
  union all
  select 'trigger functions as tested (md5 of definitions)',
         (select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.proname)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname='public' and p.proname in ('log_rag_plan_change','rag_actual_is_derived','rag_plan_source_and_smart_fill',
             'resolve_prediction_from_rag','sync_items_target_from_rag','sync_rag_actual_from_items','update_updated_at_column',
             'rag_actual_from_floor','rag_smart_target_plan','has_role','is_owner'))
           = 'b28933b86838926c23b4717dd14ad44d',   -- production, 13 Dec 2026 (11 functions)
         (select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.proname)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname='public' and p.proname in ('log_rag_plan_change','rag_actual_is_derived','rag_plan_source_and_smart_fill',
             'resolve_prediction_from_rag','sync_items_target_from_rag','sync_rag_actual_from_items','update_updated_at_column',
             'rag_actual_from_floor','rag_smart_target_plan','has_role','is_owner'))
  union all
  select 'app_role enum unchanged (13 roles)',
         (select string_agg(enumlabel, ',' order by enumsortorder) from pg_enum where enumtypid = 'public.app_role'::regtype)
           = 'admin,engineer,operator,manager,viewer,maintenance_manager,co_engineer,supervisor,planner,warehouse,quality_supervisor,production_office_admin,employee',
         null
  union all
  select 'every app owner also holds the admin role',
         not exists (select 1 from public.app_owner o where not exists (select 1 from public.user_roles r where r.user_id = o.user_id and r.role = 'admin')), null
  union all
  select 'no duplicate (date, line, shift) RAG rows',
         not exists (select 1 from public.rag_weekly_entries group by entry_date, lower(regexp_replace(line, '\s+', '', 'g')), upper(shift) having count(*) > 1), null
  union all
  select 'lines that the seed will flag (expected: Line 1-6, Tablet Line)', true,
         (select string_agg(l.name, ', ' order by l.name) from public.lines l where l.active and exists (
            select 1 from public.rag_weekly_entries w
             where lower(regexp_replace(w.line, '\s+', '', 'g')) = lower(regexp_replace(l.name, '\s+', '', 'g'))
               and (w.plan_source = 'sharepoint' or w.actual_source = 'sharepoint')))
)
select name, ok, detail from checks;
