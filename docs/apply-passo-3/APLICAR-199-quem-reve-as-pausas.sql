-- BLOCO 199 — Quem revê as pausas: uma lista de supervisores (o owner pode sempre).
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Precisa do 190. Depois de aplicar, escolher os supervisores em Clock & breaks → Break allowance.

-- ================================================================
-- BLOCO 199
-- 20261222103000_break_reviewers.sql
-- ================================================================
-- Who reviews breaks: a named list of supervisors (BLOCO 199), 22/12/2026.
--
-- Owner's decision (22/12, 10:07): the break compliance goes live with three
-- supervisors — Daniel Quiló, João Roberto and Ivan Zuccolotto — not every admin.
--
--   punch_settings.break_reviewers   the logins who decide on break occurrences and get
--                                    the break-review alerts. Empty (the default) keeps
--                                    BLOCO 190's rule: everyone with breaks.review.
--   can_review_breaks(uid)           with a list, true for the people on it and for the
--                                    owner (Admin Premium); without one, unchanged.
--                                    Every decision, the bulk decision and the alert
--                                    already ask this function, so nothing else changes.
--   break_reviewer_candidates()      who can be put on the list (admin, manager,
--                                    production office admin, supervisor), for the
--                                    settings screen; only for whoever manages breaks.
--
-- The list is edited like any other break setting, so every change lands in the audit
-- (BLOCO 190's settings trigger). Seeing the Compliance tab is unchanged.

alter table public.punch_settings add column if not exists break_reviewers uuid[] not null default '{}';

create or replace function public.can_review_breaks(uid uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select case
    when cardinality(coalesce((select s.break_reviewers from public.punch_settings s where s.id), '{}')) > 0
      -- An array expression, not a subquery: `any ((select ...))` would compare uid to
      -- the whole array (uuid = uuid[]) and fail.
      then uid = any (coalesce((select s.break_reviewers from public.punch_settings s where s.id), '{}'::uuid[]))
           or coalesce(public.is_owner(uid), false)
    else public.has_action(uid, 'breaks.review', array['admin','manager','production_office_admin']::app_role[])
  end;
$$;

revoke all on function public.can_review_breaks(uuid) from public, anon;
grant execute on function public.can_review_breaks(uuid) to authenticated;

create or replace function public.break_reviewer_candidates()
returns table (user_id uuid, name text, roles text, has_push boolean, chosen boolean)
language plpgsql stable security definer set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.can_manage_breaks(auth.uid()) then
    raise exception 'Only who manages breaks can choose the reviewers' using errcode = '42501';
  end if;
  return query
  select ur.user_id, coalesce(p.name, 'Unnamed login'),
         string_agg(distinct ur.role::text, ', '),
         exists (select 1 from public.push_subscriptions s where s.user_id = ur.user_id),
         ur.user_id = any (coalesce((select s.break_reviewers from public.punch_settings s where s.id), '{}'))
  from public.user_roles ur
  left join public.profiles p on p.id = ur.user_id
  where ur.role in ('admin', 'manager', 'production_office_admin', 'supervisor')
  group by ur.user_id, p.name
  order by 2;
end;
$$;

revoke all on function public.break_reviewer_candidates() from public, anon;
grant execute on function public.break_reviewer_candidates() to authenticated;

notify pgrst, 'reload schema';
