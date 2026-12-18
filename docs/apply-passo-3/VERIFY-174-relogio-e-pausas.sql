-- VERIFY 174 — só lê. Cada linha deve dizer true.
select 'employee_fobs'  as what, to_regclass('public.employee_fobs')  is not null as ok
union all select 'time_punches',   to_regclass('public.time_punches')   is not null
union all select 'punch_settings', exists (select 1 from public.punch_settings where id)
union all select 'kiosk_whois',    to_regprocedure('public.kiosk_whois(text)') is not null
union all select 'kiosk_punch',    to_regprocedure('public.kiosk_punch(text,text,text)') is not null
union all select 'breaks_people',  to_regprocedure('public.breaks_people()') is not null
union all select 'rls on punches', (select relrowsecurity from pg_class where oid = 'public.time_punches'::regclass)
union all select 'allowance 75/60', exists (select 1 from public.punch_settings where id and long_shift_break_min = 75 and short_shift_break_min = 60)
union all select 'fob_norm',       public.fob_norm('0002905548547') = '2905548547';
