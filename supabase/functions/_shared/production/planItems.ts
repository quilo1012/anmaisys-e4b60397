/**
 * A `manual_sku` item is production an operator logged outside the imported plan.
 * It counts as actual output, but it is not another planned job and must never
 * receive part of the shift target.
 */
export interface ProductionPlanItem {
  target_qty?: number | null;
  planned_qty?: number | null;
  notes?: string | null;
}

export function isOffPlanProductionItem(item: { notes?: string | null }): boolean {
  return String(item.notes ?? "").toLowerCase().startsWith("manual_sku");
}

/** The target carried by planned items only; off-plan output contributes zero. */
export function plannedItemTarget(item: ProductionPlanItem): number {
  return isOffPlanProductionItem(item) ? 0 : Number(item.target_qty ?? item.planned_qty ?? 0);
}

export function plannedProductionItems<T extends { notes?: string | null }>(items: T[]): T[] {
  return items.filter((item) => !isOffPlanProductionItem(item));
}

export function sumPlannedItemTargets(items: ProductionPlanItem[]): number {
  return items.reduce((sum, item) => sum + plannedItemTarget(item), 0);
}
