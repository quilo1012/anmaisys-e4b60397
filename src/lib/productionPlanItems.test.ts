import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isOffPlanProductionItem, plannedItemTarget, plannedProductionItems, sumPlannedItemTargets } from "./productionPlanItems";

describe("off-plan production never adds a second shift target", () => {
  it("counts CW2CNC's plan once when CW825CNC was started manually next", () => {
    const items = [
      { sku: "CW2CNC", target_qty: 2400, planned_qty: 2400, actual_qty: 1800, notes: "itouching:schedule" },
      { sku: "CW825CNC", target_qty: 2400, planned_qty: 2400, actual_qty: 300, notes: "manual_sku" },
    ];
    expect(sumPlannedItemTargets(items)).toBe(2400);
    expect(items[1].actual_qty).toBe(300);
  });

  it("lets iTouch update the planned row without converting or copying the manual row", () => {
    const rows = [
      { id: "manual", sku_id: "cw825cnc", actual_qty: 300, notes: "manual_sku" },
      { id: "planned", sku_id: "cw2cnc", actual_qty: 1800, notes: "itouching:schedule" },
    ];
    expect(plannedProductionItems(rows).map((r) => r.id)).toEqual(["planned"]);
    expect(rows[0]).toMatchObject({ id: "manual", actual_qty: 300, notes: "manual_sku" });
  });

  it("keeps planned null-target fallback and recognizes the manual marker case-blind", () => {
    expect(plannedItemTarget({ target_qty: null, planned_qty: 1250, notes: null })).toBe(1250);
    expect(isOffPlanProductionItem({ notes: "MANUAL_SKU" })).toBe(true);
    expect(plannedItemTarget({ target_qty: 900, planned_qty: 900, notes: "manual_sku" })).toBe(0);
  });
});

describe("the database target distribution follows the same rule", () => {
  const sql = readFileSync(resolve(__dirname, "../../drizzle/migrations/0007_off_plan_skus_never_receive_target.sql"), "utf8");

  it("excludes manual_sku rows from the target base, count and both updates", () => {
    expect(sql.match(/notes is null or notes not ilike 'manual_sku%'/g)).toHaveLength(3);
  });

  it("does not rewrite actual production or settled historical targets", () => {
    expect(sql).not.toMatch(/set\s+actual_qty/i);
    expect(sql).not.toMatch(/update\s+public\.production_items[\s\S]*?where\s+notes\s+ilike\s+'manual_sku%'/i);
  });
});
