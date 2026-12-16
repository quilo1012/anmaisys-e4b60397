-- A holiday can be three quarters of a day, not only a half.
--
-- `half_day` stays the switch that says "part of this day is holiday"; this says how
-- much. Null means a half, which is every row written before today. Vacation hours are
-- the shift's hours times the portion: 12 h shift, half day 6 h, three quarters 9 h.
alter table public.daily_allocations
  add column if not exists holiday_portion numeric(3,2);

do $$ begin
  alter table public.daily_allocations
    add constraint daily_allocations_holiday_portion_check
    check (holiday_portion is null or holiday_portion in (0.5, 0.75));
exception when duplicate_object then null; end $$;

comment on column public.daily_allocations.holiday_portion is
  'Share of the day that is holiday when half_day is true: 0.5 (default when null) or 0.75.';
