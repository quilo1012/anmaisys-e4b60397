-- BLOCO 177 — My Break Badge: cada funcionário lê só o próprio FOB.
-- Colar no SQL Editor do projeto AN Maintenance (apblxaaktftinstoidvp), não no da Lovable.
-- Já aplicado em produção em 19/12/2026 pelo Supabase MCP; colar de novo é seguro.

-- ================================================================
-- BLOCO 177
-- 20261219050100_my_break_badge_reads_own_fob.sql
-- ================================================================
-- My Break Badge (BLOCO 177): an employee reads their own FOB code, and only theirs.
--
-- The badge's code is the one the break kiosk already knows: `employee_fobs.fob_number`
-- for the employee's active FOB. Until now only people who see breaks (`breaks.view`)
-- could read that table, so an employee could not show their own code.
--
-- One more SELECT policy, OR'd with the existing ones: a row is readable by the employee
-- it belongs to, as `my_employee_id()` resolves the signed-in login. Writing stays with
-- `breaks.manage` (employee_fobs_manage); nothing else changes. No new table or column.

drop policy if exists employee_fobs_read_own on public.employee_fobs;
create policy employee_fobs_read_own on public.employee_fobs
  for select to authenticated
  using (employee_id = public.my_employee_id());

notify pgrst, 'reload schema';
