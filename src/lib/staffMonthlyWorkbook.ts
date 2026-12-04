import type { buildStaffMonthlyReport } from "./staffMonthlyReport";

export async function staffMonthlyWorkbook(report: ReturnType<typeof buildStaffMonthlyReport>) {
  const { default: Excel } = await import("exceljs");
  const workbook = new Excel.Workbook();
  workbook.creator = "AN Maintenance";
  const summary = workbook.addWorksheet("Staff by shift");
  summary.addRow([`Monthly staff — ${report.first.slice(0, 7)}`]);
  summary.addRow([`${report.first} to ${report.last}`]);
  summary.addRow(["Historical totals exclude incomplete employment dates; shifts use dated history where recorded."]);
  summary.addRow(["Shift", "Opening staff", "Starters", "Leavers", "Closing staff", "Current staff"]);
  for (const r of [...report.shifts, report.totals]) summary.addRow([r.shift, r.opening, r.starters, r.leavers, r.closing, r.current]);
  summary.addRow([`Incomplete employment dates: ${report.incomplete}`]);
  const movements = workbook.addWorksheet("Starters and leavers");
  movements.addRow([`Staff movements — ${report.first.slice(0, 7)}`]);
  movements.addRow([`${report.first} to ${report.last}`]);
  movements.addRow([]);
  movements.addRow(["Date", "Employee", "Shift", "Department", "Event"]);
  for (const e of report.movements) movements.addRow([e.on, e.name, e.shift, e.department ?? "", e.kind === "started" ? "Starter" : "Leaver"]);
  for (const sheet of [summary, movements]) {
    sheet.views = [{ state: "frozen", ySplit: 4 }];
    sheet.getRow(1).font = { bold: true, size: 16 };
    sheet.getRow(4).font = { bold: true };
    sheet.getRow(4).height = 24;
    sheet.columns.forEach((column, i) => { column.width = i === 0 ? 26 : 22; });
    const last = sheet === summary ? 4 + report.shifts.length : 4 + report.movements.length;
    sheet.addTable({ name: sheet === summary ? "StaffSummary" : "StaffMovements", ref: "A4", headerRow: true, style: { theme: "TableStyleMedium2", showRowStripes: true }, columns: (sheet.getRow(4).values as string[]).slice(1).map((name) => ({ name, filterButton: true })), rows: sheet === summary ? report.shifts.map((r) => [r.shift, r.opening, r.starters, r.leavers, r.closing, r.current]) : report.movements.map((e) => [e.on, e.name, e.shift, e.department ?? "", e.kind === "started" ? "Starter" : "Leaver"]) });
    sheet.autoFilter = { from: "A4", to: { row: Math.max(last, 4), column: sheet === summary ? 6 : 5 } };
    sheet.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "4:4" };
  }
  return workbook.xlsx.writeBuffer();
}