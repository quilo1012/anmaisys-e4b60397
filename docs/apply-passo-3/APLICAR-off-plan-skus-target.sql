-- Smart Target / Weekly RAG: an off-plan SKU is actual production, not a second plan.
--
-- Reproduction, 04/12/2026, Line 5 DAY: CW2CNC was planned. When Blender 9 ended,
-- Blender 10 started CW825CNC. My Production creates that row as `manual_sku` with
-- target/planned zero, but sync_items_target_from_rag() included every item when it
-- distributed the plan. The off-plan row then received a target too, so the two SKUs
-- could be read as two planned jobs and the shift target diverged.
--
-- This migration changes future target allocation only. actual_qty, production entries
-- and settled historical targets are never touched.

create or replace function public.sync_items_target_from_rag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _session_id uuid;
  _sum_target numeric;
  _n int;
  _new_plan numeric := coalesce(new.plan_qty, 0);
begin
  if tg_op = 'INSERT' then
    -- A RAG row created without a plan must not clear the Planner.
    if _new_plan <= 0 then
      return null;
    end if;
  elsif new.plan_qty is not distinct from old.plan_qty then
    return null;
  end if;

  select id into _session_id
    from public.production_sessions
   where session_date = new.entry_date and line = new.line and shift = new.shift
   limit 1;
  if _session_id is null then
    return null;
  end if;

  -- Only imported/planned rows share the plan. A manual_sku row records what really
  -- ran; giving it target_qty would make the same shift carry two plans.
  select coalesce(sum(coalesce(target_qty, planned_qty, 0)), 0), count(*)
    into _sum_target, _n
    from public.production_items
   where session_id = _session_id
     and (notes is null or notes not ilike 'manual_sku%');

  if _n = 0 then return null; end if;

  if _sum_target > 0 then
    update public.production_items
       set target_qty  = round(coalesce(target_qty, planned_qty, 0) * _new_plan / _sum_target),
           planned_qty = round(coalesce(target_qty, planned_qty, 0) * _new_plan / _sum_target),
           updated_at  = now()
     where session_id = _session_id
       and (notes is null or notes not ilike 'manual_sku%');
  else
    update public.production_items
       set target_qty  = round(_new_plan / _n),
           planned_qty = round(_new_plan / _n),
           updated_at  = now()
     where session_id = _session_id
       and (notes is null or notes not ilike 'manual_sku%');
  end if;

  return null;
end;
$$;

comment on function public.sync_items_target_from_rag() is
  'Distribui rag_weekly_entries.plan_qty apenas pelos itens planeados. Itens manual_sku guardam producao fora do plano e nunca recebem target; actual_qty nao e alterado.';
