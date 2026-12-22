-- BLOCO 201 — O quiosque aparece na lista de tablets do Sign in, como as linhas.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Junto com a função tablet-signin publicada (supabase functions deploy tablet-signin).
-- A ordem não importa: sem este bloco a função ignora o quiosque; sem a função nova,
-- escolher o quiosque na lista dá "Invalid credentials" e nada é criado.

-- ================================================================
-- BLOCO 201
-- 20261222170000_kiosk_on_the_tablet_list.sql
-- ================================================================
-- The FOB kiosk on the Sign in list of tablets (BLOCO 201), 22/12/2026.
--
-- Owner, 22/12/2026: the kiosk login should appear on the Sign in screen like the line
-- tablets do ("Login do kiosk aparecer igual os da line"), instead of typing its email.
--
-- The kiosk is not a line tablet and is not added to operator_line_accounts: that table
-- is read as "a line's post" by the line screen, its guard, the line chat and the InTouch
-- sync, and tablet-signin gives the operator role to any account it has to provision
-- there. A kiosk login is a row of kiosk_login_station whose user holds the kiosk role.
--
-- 1. list_tablet_accounts_public() also lists those, with kind = 'kiosk'. Like the line
--    rows, never the email and never the user_id: the id is an opaque value derived from
--    the user_id (md5, a random uuid inside, so nobody can work one from the other), and
--    the name is the profile's name.
-- 2. kiosk_signin_user(id) turns that id back into the kiosk's user, for tablet-signin
--    only (service_role). It answers only for a live user who holds the kiosk role.
--
-- tablet-signin signs a kiosk in with the password typed, and never creates a user or
-- grants a role for one.

drop function if exists public.list_tablet_accounts_public();

create function public.list_tablet_accounts_public()
returns table(id uuid, label text, line_ids uuid[], line_names text[], favicon_url text, kind text)
language sql stable security definer set search_path = public
as $$
  -- The Sign in list, read by anon. See 20260930 for why the join to auth.users and the
  -- line names. Still no email and no user_id: those never reach the browser.
  select
    o.id,
    o.label,
    o.line_ids,
    coalesce(array(select l.name from public.lines l where l.id = any(o.line_ids) order by l.name), array[]::text[]) as line_names,
    o.favicon_url,
    'line'::text as kind
  from public.operator_line_accounts o
  join auth.users u on u.id = o.user_id
  where coalesce(o.active, true) = true
  union all
  select
    md5('kiosk:' || k.user_id::text)::uuid as id,
    coalesce(nullif(btrim(p.name), ''), 'Kiosk') as label,
    array[]::uuid[] as line_ids,
    array[]::text[] as line_names,
    null::text as favicon_url,
    'kiosk'::text as kind
  from public.kiosk_login_station k
  join auth.users u on u.id = k.user_id
  left join public.profiles p on p.id = k.user_id
  where exists (select 1 from public.user_roles r where r.user_id = k.user_id and r.role::text = 'kiosk')
    and coalesce(p.active, true) = true
  order by 2 asc
$$;

revoke all on function public.list_tablet_accounts_public() from public;
grant execute on function public.list_tablet_accounts_public() to anon, authenticated, service_role;

create or replace function public.kiosk_signin_user(p_id uuid)
returns uuid
language sql stable security definer set search_path = public
as $$
  select k.user_id
  from public.kiosk_login_station k
  join auth.users u on u.id = k.user_id
  where md5('kiosk:' || k.user_id::text)::uuid = p_id
    and exists (select 1 from public.user_roles r where r.user_id = k.user_id and r.role::text = 'kiosk')
  limit 1
$$;

revoke all on function public.kiosk_signin_user(uuid) from public, anon, authenticated;
grant execute on function public.kiosk_signin_user(uuid) to service_role;

notify pgrst, 'reload schema';
