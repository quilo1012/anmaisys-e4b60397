import type ExcelJS from "exceljs";

export interface ShiftGroupRows { label: string; rows: string[][] }

const BLUE = "FF1978E5", DARK = "FF0F172A", ZEBRA = "FFF1F5F9", BORDER = "FFCBD5E1";
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const thin = { style: "thin" as const, color: { argb: BORDER } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

/** A tidy workbook: a Summary sheet with the count per shift, then one sheet per shift. */
export async function buildEmployeesByShiftWorkbook(headers: string[], groups: ShiftGroupRows[], date = new Date()) {
  const { default: Excel } = await import("exceljs");
  const wb = new Excel.Workbook();
  wb.creator = "AN Maintenance";
  const stamp = date.toLocaleDateString("en-GB");
  const total = groups.reduce((s, g) => s + g.rows.length, 0);

  const title = (ws: ExcelJS.Worksheet, text: string, span: number) => {
    ws.mergeCells(1, 1, 1, span);
    const c = ws.getCell(1, 1);
    c.value = text; c.font = { bold: true, size: 16, color: { argb: DARK } };
    ws.mergeCells(2, 1, 2, span);
    const s = ws.getCell(2, 1);
    s.value = `Generated ${stamp}`; s.font = { italic: true, size: 10, color: { argb: "FF64748B" } };
    ws.getRow(1).height = 24;
  };
  const header = (row: ExcelJS.Row) => {
    row.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = fill(BLUE); c.border = border; c.alignment = { vertical: "middle" }; });
    row.height = 20;
  };

  const sum = wb.addWorksheet("Summary", { views: [{ state: "frozen", ySplit: 4 }] });
  title(sum, "Employees by shift", 2);
  header(sum.getRow(4)); sum.getRow(4).values = ["Shift", "Employees"]; header(sum.getRow(4));
  groups.forEach((g, i) => {
    const r = sum.getRow(5 + i); r.values = [g.label, g.rows.length];
    r.eachCell((c) => { c.border = border; if (i % 2) c.fill = fill(ZEBRA); });
  });
  const t = sum.getRow(5 + groups.length); t.values = ["All shifts", total];
  t.eachCell((c) => { c.font = { bold: true }; c.border = border; c.fill = fill("FFE2E8F0"); });
  sum.getColumn(1).width = 24; sum.getColumn(2).width = 14;

  const used = new Set<string>(["summary"]);
  for (const g of groups) {
    let name = g.label.replace(/[\\/*?:[\]]/g, " ").slice(0, 28) || "Shift";
    while (used.has(name.toLowerCase())) name += "_";
    used.add(name.toLowerCase());
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 4 }] });
    title(ws, `${g.label} — ${g.rows.length} ${g.rows.length === 1 ? "employee" : "employees"}`, headers.length);
    ws.getRow(4).values = headers; header(ws.getRow(4));
    g.rows.forEach((cells, i) => {
      const r = ws.getRow(5 + i); r.values = cells;
      for (let c = 1; c <= headers.length; c++) { const cell = r.getCell(c); cell.border = border; if (i % 2) cell.fill = fill(ZEBRA); }
    });
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + g.rows.length, column: headers.length } };
    headers.forEach((h, i) => {
      const longest = Math.max(h.length, ...g.rows.map((r) => String(r[i] ?? "").length));
      ws.getColumn(i + 1).width = Math.min(Math.max(longest + 2, 10), 50);
    });
    ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "4:4" };
  }
  return wb.xlsx.writeBuffer();
}
