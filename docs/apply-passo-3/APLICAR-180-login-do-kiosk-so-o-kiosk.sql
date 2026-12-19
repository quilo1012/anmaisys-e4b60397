-- BLOCO 180 — Login do quiosque: a função `kiosk` só pode usar o quiosque. Rodar DEPOIS do 179, numa execução separada.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.

-- ================================================================
-- BLOCO 180
-- 20261219090100_a_kiosk_login_holds_the_kiosk_only.sql
-- ================================================================
-- A kiosk login (BLOCO 180): what the `kiosk` role may do — the kiosk, and nothing else.
--
-- Run after 20261219090000 (which adds the value), in a separate run.
--
-- 1. `has_action` gains a ceiling for `kiosk`, as the employee has one: whatever the
--    Permissions screen grants, a kiosk login holds `breaks.kiosk` alone. Every other
--    action — and so every RLS policy and RPC that asks `has_action` — answers no.
--    The rest of the function is as 20261218220000 left it.
-- 2. `can_punch_kiosk` counts `kiosk` among the roles that use the kiosk by default.
--
-- A kiosk login is not linked to an employee record, so `my_employee_id()` is null and
-- nothing keyed on it answers either. What is left readable to any login are settings
-- tables (shift hours, scoring weights, the banner) with no person's data in them.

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
                -- The kiosk tablet (BLOCO 179) holds the kiosk and nothing else, whatever
                -- the Permissions screen says.
                when ur.role = 'kiosk'::app_role and _action <> 'breaks.kiosk'
                  then false
                else coalesce(o.allowed, ur.role = any (_baseline))
              end
      )
    );
$$;

create or replace function public.can_punch_kiosk(uid uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_action(uid, 'breaks.kiosk', array['admin','manager','production_office_admin','operator','kiosk']::app_role[]); $$;

notify pgrst, 'reload schema';
