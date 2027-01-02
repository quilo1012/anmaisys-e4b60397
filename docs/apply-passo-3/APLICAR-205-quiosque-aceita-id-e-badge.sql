-- BLOCO 205: the kiosk takes the TimeMoto ID and the FOB / My Badge code. 02/01/2027.
-- Paste into the SQL Editor of the AN Maintenance project (apblxaaktftinstoidvp), after BLOCO 204.
-- Same SQL as supabase/migrations/20270102093000_kiosk_takes_the_id_and_the_badge.sql. Safe to run twice.

-- The kiosk takes the TimeMoto user ID as well as the FOB / My Badge code (BLOCO 205), 02/01/2027.
--
-- Owner, 02/01/2027: use both. BLOCO 188 refused the TimeMoto ID of anybody with a live FOB,
-- so giving people a My Badge code stopped the ID they type at the kiosk. Now either one is
-- the same person. A live FOB number still wins if it ever equals somebody's ID.
-- kiosk_whois, kiosk_punch, kiosk_shift_check and kiosk_board_check all ask this function.

create or replace function public.kiosk_person(p_code text)
returns table (id uuid, full_name text)
language sql stable security definer set search_path = public
as $$
  with code as (select public.fob_norm(p_code) as c)
  select x.id, x.full_name from (
    select e.id, e.full_name, 1 as pick
    from public.employee_fobs f join public.employees e on e.id = f.employee_id, code
    where f.active and e.active and f.fob_number = code.c
    union all
    select e.id, e.full_name, 2
    from public.employees e, code
    where e.active
      and e.timemoto_user_id is not null and btrim(e.timemoto_user_id) <> ''
      and public.fob_norm(e.timemoto_user_id) = code.c
  ) x
  order by x.pick
  limit 1;
$$;
revoke all on function public.kiosk_person(text) from public, anon, authenticated;
