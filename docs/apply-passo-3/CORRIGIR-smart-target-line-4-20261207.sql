-- AN Maintenance (apblxaaktftinstoidvp) only. Corrects ONE row: the Line 4 Smart Target
-- for 2026-12-07 DAY (id bcba1936-350a-481c-8ff5-bf1d91dee926).
--
-- Why: at 05:30 iTouch still listed ABE250BR as seq 1 (Scheduled, done 0), but it had already
-- run on 06/12 DAY (3,042 made). The line ran CRE250 all shift (7,872). The frozen target
-- (3,949) was ABE250BR's.
--
-- How the new number is worked out, the engine's own way: ABE250BR was the first job, it filled
-- the shift (3,949 < order 5,000) and no changeover is charged before the first job. CRE250 as
-- first job gets the same productive minutes, so
--     new total = 3,949 × CRE250 rate ÷ ABE250BR rate     (the line factor cancels out)
-- with the two Line 4 rates the engine used at 05:30 (containers/hour, as shown on the Smart
-- Target page job block / the smart-target-ahead log). The frozen row does not store them,
-- so ENTER BOTH in the `p` line below. Until you do, the update changes 0 rows.
--
-- Guards: only this id, only while expected_total is still 3949, so it cannot apply twice.

begin;

with p(r_abe, r_cre) as (values (null::numeric, null::numeric)),   -- ← e.g. (values (900, 898))
calc as (
  select round(3949 * p.r_cre / p.r_abe)::int as total, p.r_abe, p.r_cre
  from p where p.r_abe > 0 and p.r_cre > 0
)
update public.smart_target_forecasts f
set expected_total    = calc.total,
    expected_per_hour = case when f.expected_per_hour is null then null
                             else round(f.expected_per_hour * calc.total / 3949.0, 1) end,
    jobs = jsonb_build_array(jsonb_build_object(
             'sku', 'CRE250', 'order', 40000, 'expected', calc.total,
             'basis', null, 'estimated', false, 'cleaning', null)),
    notes = coalesce(f.notes, '[]'::jsonb) || jsonb_build_array(format(
             'Manual correction 08/12/2026: ABE250BR had already run on 06/12 DAY but iTouch still had it Scheduled (done 0) at 05:30, so the target was set on it. Recomputed with CRE250 as the first job (no changeover before it): 3949 x %s / %s = %s. Was 3949.',
             calc.r_cre, calc.r_abe, calc.total))
from calc
where f.id = 'bcba1936-350a-481c-8ff5-bf1d91dee926'
  and f.expected_total = 3949
returning f.id, f.session_date, f.shift, f.line, f.expected_total, f.expected_per_hour, f.jobs, f.notes;

-- Check the RETURNING row (exactly one), then:
commit;
-- or: rollback;
