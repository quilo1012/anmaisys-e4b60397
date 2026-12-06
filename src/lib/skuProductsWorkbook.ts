import ExcelJS from "exceljs";

interface ExportSku {
  code: string;
  name: string;
  category?: string | null;
  target_per_hour?: number | null;
  weight?: number | null;
  active?: boolean;
  allergens?: string[] | null;
}

/** Export stored allergens only; an unknown product stays blank for completion. */
export function skuProductsWorkbook(products: ExportSku[], template = false) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("SKUs");
  ws.addRow(["SKU", "Description", "Category", "TargetPerHour", "Weight", ...(template ? [] : ["Active"]), "Allergens"]);
  for (const p of products) {
    ws.addRow([p.code, p.name, p.category ?? "", p.target_per_hour || "", p.weight ?? "", ...(template ? [] : [p.active ? "Yes" : "No"]), (p.allergens ?? []).join(", ")]);
  }
  ws.getRow(1).font = { bold: true };
  ws.columns = [{ width: 18 }, { width: 60 }, { width: 24 }, { width: 16 }, { width: 12 }, ...(template ? [] : [{ width: 10 }]), { width: 40 }];
  ws.getColumn(template ? 6 : 7).alignment = { wrapText: true, vertical: "top" };
  return wb;
}