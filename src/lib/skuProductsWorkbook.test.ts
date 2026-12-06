import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { skuProductsWorkbook } from "./skuProductsWorkbook";

describe("SKU Products Excel allergens", () => {
  it("writes stored allergens and leaves unknown allergens blank in the downloaded XLSX", async () => {
    const wb = skuProductsWorkbook([
      { code: "CW2C", name: "Product", active: true, weight: 2000, allergens: ["Milk", "Soy"] },
      { code: "UNKNOWN", name: "Unconfirmed product", active: false, allergens: null },
      { code: "LEGACY", name: "Product without field" },
    ]);
    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(await wb.xlsx.writeBuffer());
    const ws = loaded.getWorksheet("SKUs");
    expect(ws?.getRow(2).values).toEqual([undefined, "CW2C", "Product", "", "", 2000, "Yes", "Milk, Soy"]);
    expect(ws?.getCell("G3").value).toBe("");
    expect(ws?.getCell("G4").value).toBe("");
    expect(ws?.getCell("F3").value).toBe("No");
    expect(ws?.rowCount).toBe(4);
  });

  it("includes an empty allergen field in the template without inventing sample allergens", async () => {
    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(await skuProductsWorkbook([{ code: "EXAMPLE", name: "Example", weight: 500 }], true).xlsx.writeBuffer());
    const ws = loaded.getWorksheet("SKUs");
    expect(ws?.getCell("F2").value).toBe("");
    expect(ws?.getCell("E2").value).toBe(500);
    expect(ws?.columnCount).toBe(6);
  });
});