-- BLOCO 185 — Clock & breaks: fecha as funções internas à API e limita tentativas do PIN do quiosque.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.

-- ================================================================
-- BLOCO 185
-- 20261219140000_breaks_internals_closed_and_pin_throttled.sql
-- ================================================================
-- Clock & breaks review, 19/12/2026 (BLOCO 185).
--
-- 1. `punch_state`, `break_allowance` and `break_used_minutes` are SECURITY DEFINER
--    helpers with no permission check of their own. They were callable by every
--    signed-in user, so any employee could ask, for any employee id, whether that
--    person was on a break, since when, and how many break minutes they had used.
--    Nothing in the app calls them directly: only `kiosk_whois`, `kiosk_punch`,
--    `breaks_people`, `breaks_report` and `my_break_status` do, and those run as their
--    owner, so closing the helpers to the API changes nothing for the app.
--
-- 2. The office kiosk PIN (BLOCO 181) is a 4-digit number at the shortest. The kiosk
--    screen pauses a minute after five wrong PINs, but a script holding the kiosk's
--    login could ask `kiosk_unlock` over and over. Now the server counts too: after
--    five wrong PINs in a row it refuses every PIN, right or wrong, for a minute.
--    A right PIN resets the count.

revoke all on function public.punch_state(uuid) from public, anon, authenticated;
revoke all on function public.break_allowance(uuid) from public, anon, authenticated;
revoke all on function public.break_used_minutes(uuid, timestamptz) from public, anon, authenticated;

alter table public.kiosk_pin add column if not exists wrong_tries integer not null default 0;
alter table public.kiosk_pin add column if not exists paused_until timestamptz;

create or replace function public.kiosk_unlock(p_pin text)
returns boolean
language plpgsql volatile security definer set search_path = public, extensions
as $$
declare
  v_row public.kiosk_pin%rowtype;
begin
  if not public.can_punch_kiosk(auth.uid()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_row from public.kiosk_pin where id for update;
  if v_row.pin_hash is null then
    return false;
  end if;
  if v_row.paused_until is not null and v_row.paused_until > now() then
    return false;
  end if;
  if p_pin is not null and p_pin ~ '^[0-9]{4,8}$' and v_row.pin_hash = extensions.crypt(p_pin, v_row.pin_hash) then
    update public.kiosk_pin set wrong_tries = 0, paused_until = null where id;
    return true;
  end if;
  update public.kiosk_pin
     set wrong_tries = case when v_row.wrong_tries + 1 >= 5 then 0 else v_row.wrong_tries + 1 end,
         paused_until = case when v_row.wrong_tries + 1 >= 5 then now() + interval '1 minute' else null end
   where id;
  return false;
end;
$$;

revoke all on function public.kiosk_unlock(text) from public;
revoke all on function public.kiosk_unlock(text) from anon;
grant execute on function public.kiosk_unlock(text) to authenticated;

-- A new PIN starts with a clean count.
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
  insert into public.kiosk_pin (id, pin_hash, updated_at, updated_by, wrong_tries, paused_until)
  values (true, extensions.crypt(p_pin, extensions.gen_salt('bf')), now(), auth.uid(), 0, null)
  on conflict (id) do update
    set pin_hash = excluded.pin_hash, updated_at = excluded.updated_at, updated_by = excluded.updated_by,
        wrong_tries = 0, paused_until = null;
end;
$$;

revoke all on function public.breaks_set_kiosk_pin(text) from public;
revoke all on function public.breaks_set_kiosk_pin(text) from anon;
grant execute on function public.breaks_set_kiosk_pin(text) to authenticated;

notify pgrst, 'reload schema';
