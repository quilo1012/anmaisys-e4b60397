-- APLICAR 173 — alvo ajustado no fim do turno (Smart Target).
--
-- PT: Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), no dashboard
-- do Supabase, o ficheiro inteiro. É o BLOCO 173 do APPLY-ALL-IN-ORDER.sql. Só cria uma
-- função de leitura; colar duas vezes não faz mal. Não precisa de publicar funções.
--
-- O que faz: smart_target_shift_review(data, turno) devolve, por linha, o alvo ajustado
-- (produtos feitos, paragens planeadas reais, sem o tempo de manutenção), a perda por
-- manutenção e as razões da diferença (esperas, velocidade a correr, equipa).
-- Depois: VERIFY-173-smart-target-alvo-ajustado.sql.

-- ================================================================
-- BLOCO 173
-- 20261216130000_smart_target_shift_review.sql
-- ================================================================
-- Smart Target: the adjusted target at the end of the shift (BLOCO 173).
--
-- Decided 16/12/2026. The target made at 07:15/19:15 stays the one measured. Beside it,
-- once the shift is over, smart_target_shift_review() works out what the line should
-- have made with what really happened: the products it really made, the planned stops
-- it really had (breaks, changeovers, cleans, "No Planned Shift") and the minutes lost to
-- maintenance faults, which are shown apart, as a loss. What is left between the
-- adjusted target and what was made is the line's own performance, split into extra
-- waiting (quality, warehouse, alarms) and speed while running, with the crew beside it.
--
-- How:
--   * minutes per kind come from intouch_status_log, the machine's state minute by
--     minute, classed by intouch_stop_code_catalog: parent "Maintenance Issue" (46) is
--     maintenance; planned codes are planned; quality (51), waiting, warehouse, alarms,
--     shift changeover and clean overruns are waiting; status 4 with no stop is running;
--   * the ideal minutes of what was made come from itouch_cycle_times (cycle ÷ cavities);
--   * the line's usual pace is the median, over its last 15 shifts with every product
--     timed, of ideal minutes ÷ available minutes (gross − planned − maintenance). The
--     shift itself never counts in its own pace;
--   * adjusted = available minutes × usual pace ÷ (ideal minutes per container of the
--     shift's mix). Maintenance loss = maintenance minutes at the same rate.
--
-- Only reads. Same permission as the Smart Target page.

create or replace function public.smart_target_shift_review(p_date date, p_shift text)
returns table (
  line integer,
  target integer,
  actual integer,
  adjusted integer,
  maintenance_loss integer,
  gross_minutes integer,
  planned_minutes integer,
  maintenance_minutes integer,
  waiting_minutes integer,
  waiting_usual integer,
  waiting_loss integer,
  running_minutes integer,
  speed_vs_usual numeric,
  crew integer,
  crew_usual integer,
  pace_shifts integer,
  untimed text[]
)
language sql
stable
security definer
set search_path = public
as $$
with guard as (
  select 1 where auth.role() = 'service_role'
     or (auth.uid() is not null
         and public.has_action(auth.uid(), 'smarttarget.view', array['admin', 'production_office_admin']::app_role[]))
),
shifts as (
  select d::date as d, s.shift,
         (d::date::text || case when s.shift = 'NIGHT' then '1' else '0' end) as k,
         ((d::date + case when s.shift = 'DAY' then time '06:00' else time '18:00' end) at time zone 'Europe/London') as ws,
         ((d::date + time '18:00' + case when s.shift = 'NIGHT' then interval '12 hours' else interval '0' end) at time zone 'Europe/London') as we
    from generate_series(p_date - 35, p_date, interval '1 day') d
   cross join (values ('DAY'), ('NIGHT')) s(shift)
   where p_shift in ('DAY', 'NIGHT')
     and (d::date < p_date or s.shift = 'DAY' or p_shift = 'NIGHT')
),
st as (
  select l.line as lname, l.status, l.stop_label, l.changed_at as a,
         coalesce(lead(l.changed_at) over (partition by l.machine order by l.changed_at), now()) as b
    from public.intouch_status_log l
   where l.changed_at >= ((p_date - 36)::timestamp at time zone 'Europe/London')
     and l.changed_at < ((p_date + 2)::timestamp at time zone 'Europe/London')
     and l.line ~ '^Line [1-6]$'
),
cat as (
  select distinct on (name) name, planned, parent_id
    from public.intouch_stop_code_catalog order by name, active desc
),
mins as (
  select sh.k, substring(st.lname from 'Line ([1-6])')::int as line,
    sum(extract(epoch from least(st.b, sh.we) - greatest(st.a, sh.ws)) / 60) filter (where st.status = 4 and st.stop_label is null) as run_min,
    sum(extract(epoch from least(st.b, sh.we) - greatest(st.a, sh.ws)) / 60) filter (where c.parent_id = 46 or st.stop_label in ('Maintenance Issue', 'Maintenance')) as maint_min,
    sum(extract(epoch from least(st.b, sh.we) - greatest(st.a, sh.ws)) / 60) filter (where c.planned and c.parent_id is distinct from 46) as planned_min,
    sum(extract(epoch from least(st.b, sh.we) - greatest(st.a, sh.ws)) / 60) filter (where c.parent_id = 51 or st.stop_label in
      ('Quality Issue', 'Waiting', 'Warehouse/Awaiting Packaging', 'Alarm', 'Shift Change Over', 'Over ran on drill clean', 'Over ran on drill / deep clean')) as wait_min
    from shifts sh
    join st on st.b > sh.ws and st.a < sh.we
    left join cat c on c.name = st.stop_label
   group by 1, 2
),
made_items as (
  select (s.session_date::text || case when s.shift = 'NIGHT' then '1' else '0' end) as k,
         substring(s.line from 'Line ([1-6])')::int as line,
         coalesce(sp.code, pi.sku_code_text) as code, pi.actual_qty as qty,
         (select ct.cycle_seconds / greatest(ct.cavities, 1) from public.itouch_cycle_times ct
           where ct.machine = 'Filler ' || s.line and upper(ct.sku) = upper(coalesce(sp.code, pi.sku_code_text)) limit 1) as sec_each
    from public.production_sessions s
    join public.production_items pi on pi.session_id = s.id
    left join public.sku_products sp on sp.id = pi.sku_id
   where s.session_date between p_date - 35 and p_date
     and s.line ~ '^Line [1-6]$' and pi.actual_qty > 0
),
made as (
  select k, line, sum(qty) as actual, sum(qty * sec_each) / 60 as ideal_min,
         array_agg(distinct code) filter (where sec_each is null) as untimed
    from made_items group by 1, 2
),
crew as (
  select (d.on_date::text || case when upper(d.shift) = 'NIGHT' then '1' else '0' end) as k,
         substring(h.name from 'Line ([1-6])')::int as line, count(*) as people
    from public.daily_allocations d
    join public.headcount_areas h on h.id = d.area_id
   where d.on_date between p_date - 35 and p_date and h.name ~ '^Line [1-6]$'
   group by 1, 2
),
per_shift as (
  select sh.k, sh.d, sh.shift, l.line,
         extract(epoch from sh.we - sh.ws) / 60 as gross,
         coalesce(m.planned_min, 0) as planned, coalesce(m.maint_min, 0) as maint,
         coalesce(m.wait_min, 0) as wait, m.run_min as run,
         md.actual, md.ideal_min, md.untimed, cr.people
    from shifts sh
   cross join generate_series(1, 6) l(line)
    left join mins m on m.k = sh.k and m.line = l.line
    left join made md on md.k = sh.k and md.line = l.line
    left join crew cr on cr.k = sh.k and cr.line = l.line
),
history as (
  select p.*, greatest(p.gross - p.planned - p.maint, 30) as avail
    from per_shift p
   where p.actual > 0 and p.untimed is null and p.ideal_min > 0 and p.run is not null
),
this_shift as (
  select p.*, greatest(p.gross - p.planned - p.maint, 30) as avail
    from per_shift p where p.d = p_date and p.shift = p_shift
),
usual as (
  select t.line,
    (select percentile_cont(0.5) within group (order by h.ideal_min / h.avail) from (select * from history h where h.line = t.line and h.k < t.k order by h.k desc limit 15) h)::numeric as pace,
    (select percentile_cont(0.5) within group (order by h.ideal_min / greatest(h.run, 30)) from (select * from history h where h.line = t.line and h.k < t.k order by h.k desc limit 15) h)::numeric as run_pace,
    (select percentile_cont(0.5) within group (order by h.wait) from (select * from history h where h.line = t.line and h.k < t.k order by h.k desc limit 15) h)::numeric as wait_usual,
    (select percentile_disc(0.5) within group (order by p.people) from per_shift p where p.line = t.line and p.k < t.k and p.people > 0) as crew_usual,
    (select count(*) from (select 1 from history h where h.line = t.line and h.k < t.k order by h.k desc limit 15) z) as shifts
    from this_shift t
)
select t.line,
       f.expected_total,
       t.actual::int,
       case when u.pace > 0 and t.untimed is null and t.ideal_min > 0
            then round(t.avail * u.pace / (t.ideal_min / t.actual))::int end,
       case when u.pace > 0 and t.untimed is null and t.ideal_min > 0
            then round(t.maint * u.pace / (t.ideal_min / t.actual))::int end,
       round(t.gross)::int, round(t.planned)::int, round(t.maint)::int, round(t.wait)::int,
       round(u.wait_usual)::int,
       case when u.pace > 0 and t.untimed is null and t.ideal_min > 0
            then round(greatest(t.wait - coalesce(u.wait_usual, 0), 0) * u.pace / (t.ideal_min / t.actual))::int end,
       round(t.run)::int,
       case when u.run_pace > 0 and t.run > 0 and t.untimed is null and t.ideal_min > 0
            then round(((t.ideal_min / t.run) / u.run_pace - 1) * 100, 1) end,
       t.people::int, u.crew_usual::int, u.shifts::int, t.untimed
  from this_shift t
  join usual u on u.line = t.line
  left join public.smart_target_forecasts f
    on f.session_date = p_date and f.shift = p_shift and f.line = t.line and f.shown
 where exists (select 1 from guard)
   and (t.actual > 0 or f.expected_total is not null)
 order by t.line;
$$;

revoke all on function public.smart_target_shift_review(date, text) from public, anon;
grant execute on function public.smart_target_shift_review(date, text) to authenticated, service_role;

notify pgrst, 'reload schema';
