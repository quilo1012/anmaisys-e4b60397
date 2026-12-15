-- BLOCO 167
-- APLICAR NO SQL EDITOR DO PROJETO AN Maintenance.
-- Um comentário por funcionário e período no Finance Close.
-- Não altera horas, overtime, totais nem dados existentes.
create table public.finance_close_comments (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.workforce_payroll_periods(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  comment text not null default '' check (char_length(comment) <= 2000),
  updated_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (period_id, employee_id)
);
grant select, insert, update, delete on public.finance_close_comments to authenticated;
grant all on public.finance_close_comments to service_role;
alter table public.finance_close_comments enable row level security;
create policy "Finance Close viewers read comments" on public.finance_close_comments
  for select to authenticated
  using (public.has_action((select auth.uid()), 'workforce.view', array['admin']::public.app_role[]));
create policy "Finance Close managers add comments" on public.finance_close_comments
  for insert to authenticated
  with check (public.has_action((select auth.uid()), 'workforce.manage', array['admin']::public.app_role[]));
create policy "Finance Close managers change comments" on public.finance_close_comments
  for update to authenticated
  using (public.has_action((select auth.uid()), 'workforce.manage', array['admin']::public.app_role[]))
  with check (public.has_action((select auth.uid()), 'workforce.manage', array['admin']::public.app_role[]));
create policy "Finance Close managers remove comments" on public.finance_close_comments
  for delete to authenticated
  using (public.has_action((select auth.uid()), 'workforce.manage', array['admin']::public.app_role[]));
create trigger trg_finance_close_comments_touch before update on public.finance_close_comments
  for each row execute function public.touch_updated_at();
comment on table public.finance_close_comments is 'One Finance Close comment per employee and payroll period; display and export only, never payroll arithmetic.';
notify pgrst, 'reload schema';
