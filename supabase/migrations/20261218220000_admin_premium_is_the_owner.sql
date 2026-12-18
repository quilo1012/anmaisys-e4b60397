-- Admin Premium (owner's decision, 18/12/2026).
--
-- Admin Premium is not a new value of app_role. It is an `admin` account that is also in
-- `public.app_owner`. Production checks 'admin' in about 320 places (255 policies, 64
-- functions), most of them not through has_role(); a new enum value would have locked the
-- premium account out of all of them. So the role stays `admin` and every existing rule
-- keeps working, and `is_owner()` is what the few premium-only things ask.
--
-- Only Admin Premium may:
--   * edit the Permissions Matrix (role_permission_overrides, role_mobile_hidden);
--   * read or clear the audit log (audit_logs; clear-audit-logs function);
--   * clear system data and use System settings / Root Diagnostics (clear-system function;
--     the system.* keys below);
--   * create, change, delete or set the password of another Admin, or make anyone an
--     Admin (create-user / update-user / delete-user functions).
--
-- system_settings itself stays readable and writable by admin: iTouching and RAG settings
-- pages write it day to day. Only the System screen is premium.

-- 1. has_action: the premium-only actions are held by the owner and by nobody else,
--    whatever the Permissions screen says (as the employee ceiling, a grant does nothing).
create or replace function public.has_action(_uid uuid, _action text, _baseline app_role[])
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select
    public.is_owner(_uid)
    or (
      _action <> all (array[
        'permissions.manage', 'audit.view',
        'system.clear', 'system.settings', 'system.diagnostics'
      ])
      and exists (
        select 1
        from public.user_roles ur
        left join public.role_permission_overrides o
          on o.role = ur.role and o.action = _action
        where ur.user_id = _uid
          and case
                when ur.role = 'admin'::app_role then true
                -- The ceiling comes before the override on purpose: a grant beyond it
                -- must do nothing, not merely be outvoted by the baseline.
                when ur.role = 'employee'::app_role
                 and _action <> all (array['overtime.respond', 'attendance.view_own'])
                  then false
                else coalesce(o.allowed, ur.role = any (_baseline))
              end
      )
    );
$$;

-- 2. The Permissions Matrix is written by Admin Premium only. Reading stays as it was:
--    every session needs its own role's overrides to draw its menu.
drop policy if exists "admin insert overrides" on public.role_permission_overrides;
drop policy if exists "admin update overrides" on public.role_permission_overrides;
drop policy if exists "admin delete overrides" on public.role_permission_overrides;
drop policy if exists "premium insert overrides" on public.role_permission_overrides;
drop policy if exists "premium update overrides" on public.role_permission_overrides;
drop policy if exists "premium delete overrides" on public.role_permission_overrides;
create policy "premium insert overrides" on public.role_permission_overrides
  for insert to authenticated
  with check (public.is_owner((select auth.uid())));
create policy "premium update overrides" on public.role_permission_overrides
  for update to authenticated
  using (public.is_owner((select auth.uid())))
  with check (public.is_owner((select auth.uid())));
create policy "premium delete overrides" on public.role_permission_overrides
  for delete to authenticated
  using (public.is_owner((select auth.uid())));

drop policy if exists "role_mobile_hidden admin write" on public.role_mobile_hidden;
drop policy if exists "role_mobile_hidden premium write" on public.role_mobile_hidden;
create policy "role_mobile_hidden premium write" on public.role_mobile_hidden
  for all to authenticated
  using (public.is_owner((select auth.uid())))
  with check (public.is_owner((select auth.uid())));

-- 3. The audit log is read and cleared by Admin Premium only. Writing is unchanged
--    (log-audit-event writes with the service role).
drop policy if exists "Admins can view audit logs" on public.audit_logs;
drop policy if exists "Admins can delete audit logs" on public.audit_logs;
drop policy if exists "Premium can view audit logs" on public.audit_logs;
drop policy if exists "Premium can delete audit logs" on public.audit_logs;
create policy "Premium can view audit logs" on public.audit_logs
  for select to authenticated
  using (public.is_owner((select auth.uid())));
create policy "Premium can delete audit logs" on public.audit_logs
  for delete to authenticated
  using (public.is_owner((select auth.uid())));

comment on table public.app_owner is
  'Admin Premium. An admin account listed here holds the premium-only actions '
  '(permissions.manage, audit.view, system.clear, system.settings, system.diagnostics) '
  'and is the only one who may create, change or delete another admin. '
  'See 20261218220000_admin_premium_is_the_owner.sql.';
