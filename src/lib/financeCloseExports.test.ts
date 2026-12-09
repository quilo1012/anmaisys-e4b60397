import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";
import { buildClose, closeTotals, type ClosePersonInput, type ClosePerson } from "@/lib/financeClose";
import { CLOSE_COLUMNS, pickPrintColumns } from "@/lib/financeCloseColumns";
import {
  buildClosePdf, buildCloseWorkbook, closeSubtitle, closeWarningText, REGISTER_SHEET, BALANCES_SHEET,
  type CloseExportInput,
} from "@/lib/financeCloseExports";

vi.mock("@/lib/financeReportFont", () => ({ loadFinanceReportFont: async () => undefined }));

const PERIOD = { from: "2026-08-10", to: "2026-09-06" };

const person = (over: Partial<ClosePersonInput> = {}): ClosePersonInput => ({
  employeeId: "e1", name: "Ana Silva", department: "Production", shift: "Weekend",
  partDayHours: 0, patternName: "Fri–Mon", patternDays: [5, 6, 7, 1],
  shiftsWorked: 14, shiftsHoliday: 0, plannedDates: null,
  openingBalanceMin: 0, clockedBalanceMin: 0, payrollOtHours: 0,
  absences: {}, daysPresent: 10, ...over,
});

function input(over: Partial<CloseExportInput> = {}): CloseExportInput {
  const rows = buildClose(
    [
      person(),
      person({ employeeId: "e2", name: "Bruno Costa", department: "Hygiene", clockedBalanceMin: 720 }),
      person({ employeeId: "e3", name: "Carla Dias", department: null, shift: null, clockedBalanceMin: null, payrollOtHours: null }),
    ],
    PERIOD.from, PERIOD.to,
  );
  const totals = closeTotals(rows);
  return {
    periodName: "August 2026", from: PERIOD.from, to: PERIOD.to,
    scope: "Production · Weekend",
    rows, totals,
    byCrew: [{ crew: "Weekend", totals }],
    fileBase: "finance-close-august-2026-production-weekend",
    ...over,
  };
}

type Cell = string | number | null;

/**
 * The workbook as Excel will open it: written to bytes and read back, so a test sees
 * what the file holds and not what the builder meant to put in it.
 */
async function roundTrip(i: CloseExportInput, logo?: string): Promise<ExcelJS.Workbook> {
  const built = await buildCloseWorkbook(i, { logo });
  const back = new ExcelJS.Workbook();
  await back.xlsx.load(await built.xlsx.writeBuffer());
  return back;
}

/** A cell as data: a formula reads as its cached result, an empty cell as null. */
function plain(v: ExcelJS.CellValue): Cell {
  if (v == null) return null;
  if (typeof v === "object" && "result" in v) return (v.result ?? null) as Cell;
  if (typeof v === "object" && "richText" in v) return v.richText.map((t) => t.text).join("");
  return v as Cell;
}

function sheetAoa(wb: ExcelJS.Workbook, name: string): Cell[][] {
  const ws = wb.getWorksheet(name)!;
  const out: Cell[][] = [];
  for (let r = 1; r <= ws.rowCount; r++) {
    const row: Cell[] = [];
    for (let c = 1; c <= ws.columnCount; c++) row.push(plain(ws.getCell(r, c).value));
    out.push(row);
  }
  return out;
}

/** The row holding the column names on the Overtime sheet (the band row is above it). */
const headerRowIndex = (aoa: Cell[][]) => aoa.findIndex((r) => r[0] === "Employee");

/**
 * The sentence that must leave the building with the numbers.
 *
 * Two hundred hours went unreconciled because two disagreeing sources were read as one.
 * A sheet of eighteen columns that does not say Payroll OT and Overtime are never added
 * is the same failure, printed.
 */
describe("the warning that travels with the figures", () => {
  it("says the balance runs on and that the two sources are never added", () => {
    const w = closeWarningText(closeTotals(input().rows));
    expect(w).toMatch(/hour bank/i);
    expect(w).toMatch(/never added together/i);
    expect(w).toMatch(/reported nothing, which is not zero/i);
  });

  it("says out loud when nothing has been keyed, because a 0.00 gap reads as agreement", () => {
    const rows = buildClose([person({ payrollOtHours: null })], PERIOD.from, PERIOD.to);
    expect(closeWarningText(closeTotals(rows)))
      .toMatch(/No payroll overtime has been keyed for this period at all/);
  });

  it("counts the people reported on one side only", () => {
    const rows = buildClose(
      [person({ payrollOtHours: 4 }), person({ employeeId: "e2", name: "B", clockedBalanceMin: null })],
      PERIOD.from, PERIOD.to,
    );
    expect(closeWarningText(closeTotals(rows))).toMatch(/1 person has a figure on one side only/);
  });
});

/**
 * The figure that was not keeping to the convention its own warning states.
 *
 * `overtime_entries` is empty across all 29 periods — the office has never keyed a
 * payroll overtime hour, in any of them. The Δ already said "—" for that, and the
 * warning text already said "a dash means that side reported nothing, which is not
 * zero", but the Payroll OT figure itself printed `0.00`. On the document finance pays
 * from, that reads as overtime checked and found to be none, rather than as a column
 * nobody has ever filled in.
 */
describe("Payroll OT when the office has keyed nothing", () => {
  const empty = () => {
    const rows = buildClose([person({ payrollOtHours: null })], PERIOD.from, PERIOD.to);
    return { rows, totals: closeTotals(rows) };
  };

  it("knows the difference between nothing keyed and nothing owed", () => {
    expect(empty().totals.payrollEmpty).toBe(true);
    // A real zero is a measurement, and must not be mistaken for the absence of one.
    const zero = buildClose([person({ payrollOtHours: 0 })], PERIOD.from, PERIOD.to);
    expect(closeTotals(zero).payrollEmpty).toBe(false);
  });

  it("leaves the cell empty in the workbook rather than writing a nought", async () => {
    const wb = await roundTrip(input({ ...empty(), byCrew: [{ crew: "Weekend", totals: empty().totals }] }));
    const rows = sheetAoa(wb, "Summary");
    const line = rows.find((r) => r.some((c) => c === "Payroll OT"));
    expect(line).toBeDefined();
    // null, not 0 — a spreadsheet sums a nought and ignores a blank, and this figure
    // is one somebody will total a column of.
    expect(line!.some((c) => c === 0)).toBe(false);
  });

  it("still prints a real figure when one was keyed", () => {
    const rows = buildClose([person({ payrollOtHours: 4 })], PERIOD.from, PERIOD.to);
    const t = closeTotals(rows);
    expect(t.payrollEmpty).toBe(false);
    expect(t.payrollOtHours).toBe(4);
  });
});

describe("the subtitle both formats carry", () => {
  it("names the period and the filter, so a printed sheet says what it covers", () => {
    expect(closeSubtitle(input())).toContain("August 2026");
    expect(closeSubtitle(input())).toContain("Production · Weekend");
  });

  it("says so when nothing is filtered, rather than leaving the reader to assume", () => {
    expect(closeSubtitle({ ...input(), scope: "" })).toContain("Every crew, every department");
  });
});

/** The generator has to survive being run, not merely compile. */
describe("the PDF", () => {
  it("builds without throwing and produces at least one page", async () => {
    const doc = await buildClosePdf(input());
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it("is landscape, because eighteen columns do not fit a portrait page", async () => {
    const doc = await buildClosePdf(input());
    expect(doc.internal.pageSize.getWidth()).toBeGreaterThan(doc.internal.pageSize.getHeight());
  });

  it("builds for an empty close rather than throwing at whoever filtered to nobody", async () => {
    const doc = await buildClosePdf({ ...input(), rows: [], byCrew: [] });
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  /**
   * The columns have to fill the page, and autoTable only says so on the console.
   *
   * With every width fixed there is nothing elastic to absorb the slack, so 264 mm of
   * columns on a 269 mm page printed five millimetres narrow and logged "5 units width
   * could not fit page" — a message that reads like an overflow, means the opposite,
   * and which nobody would ever have seen. Asserted rather than eyeballed.
   */
  it("lays the columns out with no width left over and none overflowing", async () => {
    const complaints: unknown[][] = [];
    const spies = (["error", "warn", "log"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { complaints.push(a); }));
    try {
      await buildClosePdf(input());
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
    const fit = complaints.flat().filter(
      (m) => typeof m === "string" && /could not fit page/i.test(m),
    );
    expect(fit).toEqual([]);
  });
});

/**
 * The workbook payroll adds up.
 *
 * These assertions are the whole reason the Excel export exists rather than a second
 * CSV: numbers that are numbers, and empty cells where a side reported nothing.
 */
describe("the workbook", () => {
  it("carries the sheets in the order finance reads them", async () => {
    const wb = await roundTrip(input());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Summary", "Overtime", "By crew"]);
  });

  it("bands the Overtime sheet over the column names, covering every column", async () => {
    const wb = await roundTrip(input());
    const aoa = sheetAoa(wb, REGISTER_SHEET);
    const h = headerRowIndex(aoa);
    expect(aoa[h]).toEqual(CLOSE_COLUMNS.map((c) => c.header));
    // The band the screen used to get wrong: Payroll OT must not sit under "Days away".
    const payrollAt = CLOSE_COLUMNS.findIndex((c) => c.key === "payrollOtHours");
    const bandStart = CLOSE_COLUMNS.findIndex((c) => c.band === "clockedHours");
    expect(aoa[h - 1][bandStart]).toBe("Hours · from the clocks");
    const ws = wb.getWorksheet(REGISTER_SHEET)!;
    // Merged: the payroll column's band cell is the same cell as the band's first.
    expect(ws.getCell(h, payrollAt + 1).master.address).toBe(ws.getCell(h, bandStart + 1).address);
  });

  /**
   * The bug this file was changed for: the print settings narrowed the paper and the
   * PDF, and the workbook still came out with every column. What was ticked is what the
   * file carries — in the close's own order, with the bands counted off those columns.
   */
  it("carries ONLY the columns ticked in the print settings", async () => {
    const cols = pickPrintColumns(["name", "department", "overtimeHours", "owedHours", "sick"]);
    const wb = await roundTrip(input({ columns: cols }));
    const aoa = sheetAoa(wb, REGISTER_SHEET);
    const h = headerRowIndex(aoa);
    expect(aoa[h]).toEqual(["Employee", "Department", "Overtime", "Deducted", "Sick"]);
    expect(wb.getWorksheet(REGISTER_SHEET)!.columnCount).toBe(5);
    // The band row is counted off the chosen columns, not the full eighteen.
    expect(aoa[h - 1][2]).toBe("Hours · from the clocks");
    expect(aoa[h - 1][4]).toBe("Days away");
    // And the values line up under those headers.
    const bruno = aoa.find((r) => r[0] === "Bruno Costa")!;
    expect(bruno[1]).toBe("Hygiene");
  });

  it("writes the employee's period comment into the Excel register", async () => {
    const rows = buildClose([person({ comment: "Checked with payroll" })], PERIOD.from, PERIOD.to);
    const aoa = sheetAoa(await roundTrip(input({ rows, totals: closeTotals(rows), byCrew: [] })), REGISTER_SHEET);
    const h = headerRowIndex(aoa);
    const commentAt = aoa[h].indexOf("Comments");
    expect(commentAt).toBeGreaterThan(0);
    expect(aoa.find((r) => r[0] === "Ana Silva")![commentAt]).toBe("Checked with payroll");
  });

  it("hands over hours as numbers, so the column can be summed", async () => {
    const aoa = sheetAoa(await roundTrip(input()), REGISTER_SHEET);
    const at = CLOSE_COLUMNS.findIndex((c) => c.key === "clockedOtHours");
    // By name, not by position: buildClose sorts by the size of the disagreement, so
    // the sheet's row order is not the order the people were assembled in.
    const bruno = aoa.find((r) => r[0] === "Bruno Costa")!;
    expect(bruno[at]).toBe(12); // 720 minutes
    expect(typeof bruno[at]).toBe("number");
  });

  it("leaves an unreported figure an EMPTY cell, never a zero and never a dash", async () => {
    const aoa = sheetAoa(await roundTrip(input()), REGISTER_SHEET);
    const at = CLOSE_COLUMNS.findIndex((c) => c.key === "payrollOtHours");
    // Carla reported on neither side; Ana reported a genuine zero. The sheet has to
    // tell them apart, which is the entire reason this is not a second CSV.
    expect(aoa.find((r) => r[0] === "Carla Dias")![at]).toBeNull();
    expect(aoa.find((r) => r[0] === "Ana Silva")![at]).toBe(0);
  });

  it("closes the register with live totals that follow the autofilter", async () => {
    const wb = await roundTrip(input());
    const ws = wb.getWorksheet(REGISTER_SHEET)!;
    const aoa = sheetAoa(wb, REGISTER_SHEET);
    const totalRow = aoa.findIndex((r) => typeof r[0] === "string" && r[0].startsWith("Total"));
    expect(aoa[totalRow][0]).toBe("Total · 3 people");
    const at = CLOSE_COLUMNS.findIndex((c) => c.key === "clockedOtHours");
    const cell = ws.getCell(totalRow + 1, at + 1).value as ExcelJS.CellFormulaValue;
    expect(cell.formula).toMatch(/^SUBTOTAL\(109,/);
    expect(cell.result).toBe(12);
  });

  it("leaves the gap blank on the summary when nothing was keyed to compare", async () => {
    const rows = buildClose([person({ payrollOtHours: null })], PERIOD.from, PERIOD.to);
    const totals = closeTotals(rows);
    const wb = await roundTrip({ ...input(), rows, totals, byCrew: [{ crew: "Weekend", totals }] });
    const gap = sheetAoa(wb, "Summary").find((r) => r[0] === "Gap to settle");
    expect(gap![1]).toBeNull();
  });

  it("prints the warning on the summary, since a workbook is forwarded more than a printout", async () => {
    const summary = sheetAoa(await roundTrip(input()), "Summary");
    expect(summary.some((r) => typeof r[0] === "string" && /hour bank/i.test(r[0]))).toBe(true);
  });

  it("freezes the header, filters the header row and repeats it on every printed page", async () => {
    const wb = await roundTrip(input());
    const ws = wb.getWorksheet(REGISTER_SHEET)!;
    const h = headerRowIndex(sheetAoa(wb, REGISTER_SHEET)) + 1;
    // Rows only: a frozen column clipped the letterhead and opened the sheet one
    // column in.
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: h });
    expect((ws.views[0] as { xSplit?: number }).xSplit ?? 0).toBe(0);
    expect(String(ws.autoFilter)).toContain(`A${h}`);
    expect(ws.pageSetup.printTitlesRow).toBe(`${h - 1}:${h}`);
    expect(ws.pageSetup.fitToWidth).toBe(1);
  });

  it("turns the paper the same way as the printed sheet", async () => {
    const narrow = await roundTrip(input({ columns: pickPrintColumns(["name", "overtimeHours"]) }));
    expect(narrow.getWorksheet(REGISTER_SHEET)!.pageSetup.orientation).toBe("portrait");
    const wide = await roundTrip(input());
    expect(wide.getWorksheet(REGISTER_SHEET)!.pageSetup.orientation).toBe("landscape");
  });

  it("shows whole days as whole numbers, not with a trailing point", async () => {
    const ws = (await roundTrip(input())).getWorksheet(REGISTER_SHEET)!;
    const at = CLOSE_COLUMNS.findIndex((c) => c.key === "daysPresent");
    expect(ws.getCell(10, at + 1).numFmt ?? "General").toBe("General");
  });

  it("says person, not people, for a close of one", async () => {
    const rows = buildClose([person()], PERIOD.from, PERIOD.to);
    const wb = await roundTrip({ ...input(), rows, totals: closeTotals(rows) });
    expect(sheetAoa(wb, REGISTER_SHEET).some((r) => r[0] === "Total · 1 person")).toBe(true);
  });

  it("does not merge the title across a single column when only the name is ticked", async () => {
    const wb = await roundTrip(input({ columns: pickPrintColumns([]) }));
    const ws = wb.getWorksheet(REGISTER_SHEET)!;
    expect(ws.getCell("A1").isMerged).toBe(false);
    expect(sheetAoa(wb, REGISTER_SHEET).some((r) => r[0] === "Employee")).toBe(true);
  });

  it("puts the company logo on every sheet when it could be loaded", async () => {
    // 1×1 white JPEG.
    const jpeg = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
    const wb = await roundTrip(input(), jpeg);
    for (const ws of wb.worksheets) expect(ws.getImages()).toHaveLength(1);
    // The title moves beside the logo rather than under it.
    expect(wb.getWorksheet(REGISTER_SHEET)!.getCell("B1").value).toBe("Finance Close · Overtime");
  });

  it("still builds, with the title at the margin, when the logo could not be loaded", async () => {
    const wb = await roundTrip(input());
    expect(wb.getWorksheet(REGISTER_SHEET)!.getImages()).toHaveLength(0);
    expect(wb.getWorksheet(REGISTER_SHEET)!.getCell("A1").value).toBe("Finance Close · Overtime");
  });

  it("does not merge the letterhead, so the title is never clipped", async () => {
    const ws = (await roundTrip(input())).getWorksheet(REGISTER_SHEET)!;
    expect(ws.getCell("A1").isMerged).toBe(false);
    expect(ws.getCell("A2").isMerged).toBe(false);
  });

  it("leaves room for the filter button beside every column name", async () => {
    // Read from the built workbook: ExcelJS folds neighbouring equal widths into one
    // <col> range on write and loses the width of all but the first on read.
    const ws = (await buildCloseWorkbook(input())).getWorksheet(REGISTER_SHEET)!;
    CLOSE_COLUMNS.forEach((c, i) => expect(ws.getColumn(i + 1).width!).toBeGreaterThanOrEqual(c.header.length + 5));
  });

  it("leaves out the Payroll balances tab when nothing was keyed, and adds it when something was", async () => {
    expect((await roundTrip(input())).getWorksheet(BALANCES_SHEET)).toBeUndefined();
    const wb = await roundTrip(input({
      payrollRegister: [{ name: "Ana Silva", employeeRef: "1001", department: "Production", hours: 4, note: "", importedAt: null, sourceNote: "payroll.xlsx" }],
    }));
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Summary", "Overtime", "By crew", BALANCES_SHEET]);
    expect(sheetAoa(wb, BALANCES_SHEET).some((r) => r[0] === "Ana Silva" && r[3] === 4)).toBe(true);
  });

  it("builds for an empty close rather than throwing", async () => {
    const rows: ClosePerson[] = [];
    const wb = await roundTrip({ ...input(), rows, totals: closeTotals(rows), byCrew: [] });
    expect(wb.getWorksheet(REGISTER_SHEET)).toBeDefined();
  });
});

describe("a period still running", () => {
  it("prints the period's own dates and says where the counting stopped", () => {
    // The screen opens on the period covering today. Printing 07/09 as the period's end
    // would say the period is one day long; printing 11/10 alone would say the figures
    // cover twenty-six days nobody has worked yet. The sheet has to say both.
    const s = closeSubtitle({
      periodName: "September 2026", from: "2026-09-07", to: "2026-10-11",
      countedTo: "2026-09-07", scope: "",
    });
    expect(s).toContain("07/09/2026 → 11/10/2026");
    expect(s).toContain("counted to 07/09/2026");
  });

  it("says nothing extra once the period has closed", () => {
    const s = closeSubtitle({
      periodName: "August 2026", from: "2026-08-10", to: "2026-09-06",
      countedTo: "2026-09-06", scope: "",
    });
    expect(s).not.toContain("counted to");
  });
});

describe("employees exported by shift and department", () => {
  async function grouped(rows: ClosePerson[], columns = CLOSE_COLUMNS) {
    const wb = await buildCloseWorkbook(input({ rows, totals: closeTotals(rows), columns }), { groupByShiftDepartment: true });
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(await wb.xlsx.writeBuffer());
    return back;
  }

  it("keeps each employee in their own shift/department with the same numeric hours", async () => {
    const rows = buildClose([
      person({ employeeId: "d1", name: "Zoe", shift: "Day", department: "Production", clockedBalanceMin: 120 }),
      person({ employeeId: "d2", name: "Ana", shift: "Day", department: "Production", clockedBalanceMin: 240 }),
      person({ employeeId: "n1", name: "Nuno", shift: "Night", department: "Production", clockedBalanceMin: 180 }),
      person({ employeeId: "h1", name: "Helen", shift: "Day", department: "Hygiene", clockedBalanceMin: 60 }),
    ], PERIOD.from, PERIOD.to);
    const wb = await grouped(rows);
    const sheets = wb.worksheets.filter((ws) => ws.name.includes(" · "));
    expect(sheets).toHaveLength(3);
    const data = sheetAoa(wb, "Day · Production");
    const header = headerRowIndex(data);
    const overtime = data[header].indexOf("Overtime");
    expect(data.slice(header + 1, header + 3).map((r) => [r[0], r[overtime]])).toEqual([["Ana", 4], ["Zoe", 2]]);
    expect(data[header + 3][overtime]).toBe(6);
    expect(sheetAoa(wb, "Night · Production").some((r) => r[0] === "Nuno")).toBe(true);
    const names = sheets.flatMap((ws) => sheetAoa(wb, ws.name).map((r) => r[0])).filter((v) => ["Ana", "Zoe", "Nuno", "Helen"].includes(String(v)));
    expect(names.sort()).toEqual(["Ana", "Helen", "Nuno", "Zoe"]);
  });

  it("exports only the supplied filtered employees and includes shift and department even when print columns hide them", async () => {
    const rows = input().rows.filter((r) => r.department === "Production");
    const wb = await grouped(rows, pickPrintColumns(["name", "overtimeHours"]));
    const data = sheetAoa(wb, "Weekend · Production");
    const header = headerRowIndex(data);
    expect(data[header].slice(0, 5)).toEqual(["Employee", "Emp. no.", "Shift", "Department", "Overtime"]);
    expect(data[header + 1].slice(0, 5)).toEqual(["Ana Silva", null, "Weekend", "Production", 0]);
    expect(wb.getWorksheet("Weekend · Hygiene")).toBeUndefined();
  });

  it("keeps unknown groups and distinguishes long or invalid sheet names without losing people", async () => {
    const rows = buildClose([
      person({ employeeId: "a", name: "Unknown", shift: null, department: " " }),
      person({ employeeId: "b", name: "One", shift: "Day", department: "Very long department name / production A" }),
      person({ employeeId: "c", name: "Two", shift: "Day", department: "Very long department name / production B" }),
    ], PERIOD.from, PERIOD.to);
    const wb = await grouped(rows);
    const groups = wb.worksheets.filter((ws) => !["Summary", REGISTER_SHEET, "By crew"].includes(ws.name));
    expect(groups).toHaveLength(3);
    expect(new Set(groups.map((ws) => ws.name.toLowerCase())).size).toBe(3);
    for (const ws of groups) {
      expect(ws.name.length).toBeLessThanOrEqual(31);
      expect(/[\\/*?:\[\]]/.test(ws.name)).toBe(false);
    }
    const unknown = groups.find((ws) => sheetAoa(wb, ws.name).some((r) => r[0] === "Unknown"));
    expect(unknown).toBeDefined();
  });
});

import { isNegativeText as _neg, redNegativeFmt as _fmt } from "./financeCloseExports";
describe("negatives in red", () => {
  it("detects negative figures, not the dash placeholder", () => {
    expect(_neg("-1.50")).toBe(true);
    expect(_neg("−2h")).toBe(true);
    expect(_neg(-3)).toBe(true);
    expect(_neg("—")).toBe(false);
    expect(_neg("1.50")).toBe(false);
    expect(_neg(0)).toBe(false);
  });
  it("gives Excel a red negative section", () => {
    expect(_fmt("0.00")).toBe("0.00;[Red]-0.00");
    expect(_fmt("dd/mm/yyyy")).toBe("dd/mm/yyyy");
  });
});
