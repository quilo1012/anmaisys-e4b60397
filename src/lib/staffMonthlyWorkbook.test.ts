import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildStaffMonthlyReport } from "./staffMonthlyReport";
import { staffMonthlyWorkbook } from "./staffMonthlyWorkbook";
describe("Monthly staff workbook", () => {
  it("exports numeric shift totals and the same dated movements as the monthly report", async () => {
    const report = buildStaffMonthlyReport([{ id: "one", full_name: "Ana", active: true, department: "Production", shift_group: "Night", started_on: "2026-12-04", left_on: null }], new Date(2026, 11, 1), "2026-12-04");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await staffMonthlyWorkbook(report));
    const summary = workbook.getWorksheet("Staff by shift");
    const movements = workbook.getWorksheet("Starters and leavers");
    expect(summary?.getCell("A5").value).toBe("Night");
    expect(summary?.getCell("C5").value).toBe(1);
    expect(summary?.getCell("E5").value).toBe(1);
    expect(summary?.getCell("A6").value).toBe("All shifts");
    expect(movements?.getCell("A5").value).toBe("2026-12-04");
    expect(movements?.getCell("B5").value).toBe("Ana");
  });
});