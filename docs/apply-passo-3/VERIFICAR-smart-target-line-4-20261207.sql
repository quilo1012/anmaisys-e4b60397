-- READ ONLY: evidence for Line 4, 07 Dec 2026, Day. Run on AN Maintenance.
-- This changes no queue, plan, target or production row.
begin;
set transaction read only;

-- 1. The complete preserved queue for the shift, every line, in stored queue order.
select
  id, session_date, shift, line, seq, sku, order_qty, done_qty, status,
  fetched_at, fetched_by
from public.smart_target_queue_snapshots
where session_date = '2026-12-07' and shift = 'DAY'
order by line, seq, sku, id;

-- 2. The saved Line 4 forecast and the exact products used for its target.
select
  id, session_date, shift, line, shown, expected_total, expected_per_hour,
  status, confidence, factor, factor_shifts, jobs, engine_version,
  frozen_at, frozen_by, source, queue_read_at, notes
from public.smart_target_forecasts
where session_date = '2026-12-07' and shift = 'DAY' and line = 4;

-- 3. Production Control's Line 4 plan and actual rows, including the preceding shift.
-- linked_sku shows the catalogue code when sku_id takes precedence over sku_code_text.
select
  s.id as session_id, s.line, s.session_date, s.shift, s.started_at,
  i.id as item_id, i.display_order, i.sku_id, p.code as linked_sku,
  i.sku_code_text, i.planned_qty, i.actual_qty, i.created_at, i.notes
from public.production_sessions s
left join public.production_items i on i.session_id = s.id
left join public.sku_products p on p.id = i.sku_id
where s.line = 'Line 4'
  and s.session_date between '2026-12-06' and '2026-12-07'
order by s.session_date, s.shift, s.started_at, i.display_order, i.created_at, i.id;

rollback;
