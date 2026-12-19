-- BLOCO 181 — Um PIN único do quiosque, definido pelo escritório em Clock & breaks.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.

-- ================================================================
-- BLOCO 181
-- 20261219100000_one_kiosk_pin.sql
-- ================================================================
-- One kiosk PIN, set by the office (BLOCO 181).
--
-- Until now a tablet was locked to its station with a PIN typed at the tablet and
-- kept in that tablet's browser. Two tablets meant two PINs, a forgotten one meant
-- clearing the browser, and changing it meant walking to every tablet.
--
-- Now there can be one PIN for every kiosk tablet, set and changed on Clock & breaks
-- by whoever manages breaks. It is kept as a bcrypt hash in a table nobody reads: no
-- policy, no grant. Three functions are the only way in:
--
--   breaks_set_kiosk_pin(pin)  — breaks.manage: set it (4–8 digits), or clear it (null).
--   kiosk_pin_is_set()         — the kiosk and breaks.view: whether there is one.
--   kiosk_unlock(pin)          — the kiosk: true when the PIN matches. Never the hash.
--
-- With no PIN set, the tablets keep their own PIN, so nothing changes for a tablet
-- until the office sets one.

create table if not exists public.kiosk_pin (
  id boolean primary key default true check (id),
  pin_hash text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.kiosk_pin enable row level security;
revoke all on table public.kiosk_pin from public;
revoke all on table public.kiosk_pin from anon;
revoke all on table public.kiosk_pin from authenticated;

create or replace function public.breaks_set_kiosk_pin(p_pin text)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
begin
  if not public.can_manage_breaks(auth.uid()) then
    raise exception 'Only whoever manages breaks sets the kiosk PIN' using errcode = '42501';
  end if;
  if p_pin is null then
    delete from public.kiosk_pin where id;
    return;
  end if;
  if p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'The kiosk PIN is 4 to 8 digits' using errcode = '22023';
  end if;
  insert into public.kiosk_pin (id, pin_hash, updated_at, updated_by)
  values (true, extensions.crypt(p_pin, extensions.gen_salt('bf')), now(), auth.uid())
  on conflict (id) do update
    set pin_hash = excluded.pin_hash, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
end;
$$;

create or replace function public.kiosk_pin_is_set()
returns boolean
language plpgsql stable security definer set search_path = public
as $$
begin
  if not (public.can_punch_kiosk(auth.uid()) or public.can_view_breaks(auth.uid())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return exists (select 1 from public.kiosk_pin where id);
end;
$$;

create or replace function public.kiosk_unlock(p_pin text)
returns boolean
language plpgsql stable security definer set search_path = public, extensions
as $$
declare
  v_hash text;
begin
  if not public.can_punch_kiosk(auth.uid()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select pin_hash into v_hash from public.kiosk_pin where id;
  if v_hash is null or p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
    return false;
  end if;
  return v_hash = extensions.crypt(p_pin, v_hash);
end;
$$;

revoke all on function public.breaks_set_kiosk_pin(text) from public;
revoke all on function public.breaks_set_kiosk_pin(text) from anon;
revoke all on function public.kiosk_pin_is_set() from public;
revoke all on function public.kiosk_pin_is_set() from anon;
revoke all on function public.kiosk_unlock(text) from public;
revoke all on function public.kiosk_unlock(text) from anon;
grant execute on function public.breaks_set_kiosk_pin(text) to authenticated;
grant execute on function public.kiosk_pin_is_set() to authenticated;
grant execute on function public.kiosk_unlock(text) to authenticated;

notify pgrst, 'reload schema';
