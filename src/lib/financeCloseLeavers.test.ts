/**
 * A leaver stays in the finance close for the days they worked.
 *
 * Nelson Junior worked two days and left on 07/12/2026. The close read active
 * employees only, so he was on no export and nobody paid him. These pin that a leaver
 * inside the period is in the rows, the CSV, the register, the PDF and the Leavers
 * sheet, and that the rota stops charging them after the day they left.
 */
import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";
import {
  buildClose, closeTotals, closeLeavers, closeStarters, closeToCsvRows, CLOSE_HEADERS, inClosePeriod,
  type ClosePersonInput,
} from "@/lib/financeClose";
import { CLOSE_COLUMNS, closeDisplayValues } from "@/lib/financeCloseColumns";
import {
  buildClosePdf, buildCloseWorkbook, LEAVERS_SHEET, STARTERS_SHEET, REGISTER_SHEET, type CloseExportInput,
} from "@/lib/financeCloseExports";

vi.mock("@/lib/financeReportFont", () => ({ loadFinanceReportFont: async () => undefined }));
vi.mock("jspdf-autotable", async (orig) => {
  const real = (await orig()) as { default: (...a: unknown[]) => unknown };
  return { default: vi.fn((...a: unknown[]) => real.default(...a)) };
});

const FROM = "2026-11-30";
const TO = "2026-12-27";

const person = (over: Partial<ClosePersonInput> = {}): ClosePersonInput => ({
  employeeId: "e1", name: "Ana Silva", department: "Production", shift: "Weekend",
  partDayHours: 0, patternName: "Fri–Mon", patternDays: [5, 6, 7, 1],
  shiftsWorked: 10, shiftsHoliday: 0, plannedDates: null,
  openingBalanceMin: 0, clockedBalanceMin: 0, payrollOtHours: null,
  absences: {}, daysPresent: 10, ...over,
});

const nelson = person({
  employeeId: "nj", name: "Nelson Junior", leftOn: "2026-12-07",
  shiftsWorked: 2, daysPresent: 2, clockedBalanceMin: 0,
});

function input(): CloseExportInput {
  const rows = buildClose([person(), nelson], FROM, TO);
  const totals = closeTotals(rows);
  return {
    periodName: "December 2026", from: FROM, to: TO, scope: "",
    rows, totals, byCrew: [{ crew: "Weekend", totals }], fileBase: "close",
  };
}

describe("who belongs in the close", () => {
  it("keeps current staff and anybody who left on or after the first day", () => {
    expect(inClosePeriod({ active: true, left_on: null }, FROM)).toBe(true);
    expect(inClosePeriod({ active: false, left_on: "2026-12-07" }, FROM)).toBe(true);
    expect(inClosePeriod({ active: false, left_on: FROM }, FROM)).toBe(true);
  });

  it("leaves out people who left before the period, or with no date", () => {
    expect(inClosePeriod({ active: false, left_on: "2026-11-29" }, FROM)).toBe(false);
    expect(inClosePeriod({ active: false, left_on: null }, FROM)).toBe(false);
  });
});

describe("a leaver's figures", () => {
  it("are due shifts only up to the day they left", () => {
    const [n] = buildClose([nelson], FROM, TO);
    // Fri–Mon from Mon 30/11 to Mon 07/12: 30/11, 04/12, 05/12, 06/12, 07/12.
    expect(n.shiftsDue).toBe(5);
    const [stayed] = buildClose([{ ...nelson, leftOn: null }], FROM, TO);
    expect(stayed.shiftsDue!).toBeGreaterThan(n.shiftsDue!);
  });

  it("are in the CSV with the day they left", () => {
    const rows = buildClose([nelson], FROM, TO);
    const csv = closeToCsvRows(rows)[0];
    expect(csv[CLOSE_HEADERS.indexOf("Left on")]).toBe("07/12/2026");
  });

  it("are flagged beside the name on paper and in the Left on column", () => {
    const [n] = buildClose([nelson], FROM, TO);
    const shown = closeDisplayValues(n, CLOSE_COLUMNS);
    expect(shown[0]).toBe("Nelson Junior (left 07/12/2026)");
    expect(shown[CLOSE_COLUMNS.findIndex((c) => c.key === "leftOn")]).toBe("07/12/2026");
    expect(closeLeavers(buildClose([person(), nelson], FROM, TO)).map((r) => r.name)).toEqual(["Nelson Junior"]);
  });
});

describe("the exports", () => {
  it("put the leaver in the register and on a Leavers sheet", async () => {
    const built = await buildCloseWorkbook(input());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await built.xlsx.writeBuffer());

    const names = (ws: ExcelJS.Worksheet) => {
      const out: string[] = [];
      ws.eachRow((row) => { const v = row.getCell(1).value; if (typeof v === "string") out.push(v); });
      return out;
    };
    expect(names(wb.getWorksheet(REGISTER_SHEET)!)).toContain("Nelson Junior");
    const leavers = wb.getWorksheet(LEAVERS_SHEET)!;
    expect(leavers).toBeTruthy();
    expect(names(leavers)).toContain("Nelson Junior");
    expect(names(leavers)).not.toContain("Ana Silva");
  });

  it("have no Leavers sheet when nobody left", async () => {
    const i = input();
    const rows = i.rows.filter((r) => !r.leftOn);
    const wb = await buildCloseWorkbook({ ...i, rows, totals: closeTotals(rows) });
    expect(wb.getWorksheet(LEAVERS_SHEET)).toBeUndefined();
  });

  it("print a Leavers table in the PDF", async () => {
    const autoTable = (await import("jspdf-autotable")).default as unknown as ReturnType<typeof vi.fn>;
    const before = autoTable.mock.calls.length;
    await buildClosePdf(input());
    const heads = autoTable.mock.calls.slice(before).map((c) => JSON.stringify((c[1] as { head?: unknown }).head ?? ""));
    expect(heads.some((h) => h.includes("Leavers this period (1)"))).toBe(true);
  });
});

describe("new starters", () => {
  const karol = person({
    employeeId: "ks", name: "Karol Novo", startedOn: "2026-12-11",
    shiftsWorked: 6, daysPresent: 6,
  });

  it("are left out when they start after the period ends", () => {
    expect(inClosePeriod({ active: true, started_on: "2026-12-28" }, FROM, TO)).toBe(false);
    expect(inClosePeriod({ active: true, started_on: "2026-12-11" }, FROM, TO)).toBe(true);
  });

  it("are due shifts only from their first day", () => {
    const [k] = buildClose([karol], FROM, TO);
    // Fri–Mon from Fri 11/12 to Sun 27/12: three Fri–Sun weekends plus Mon 14/12 and 21/12.
    expect(k.shiftsDue).toBe(11);
    const [always] = buildClose([{ ...karol, startedOn: null }], FROM, TO);
    expect(always.shiftsDue!).toBeGreaterThan(k.shiftsDue!);
  });

  it("carry their first day to the CSV, the name tag and the Started on column", () => {
    const [k] = buildClose([karol], FROM, TO);
    expect(closeToCsvRows([k])[0][CLOSE_HEADERS.indexOf("Started on")]).toBe("11/12/2026");
    const shown = closeDisplayValues(k, CLOSE_COLUMNS);
    expect(shown[0]).toBe("Karol Novo (started 11/12/2026)");
    expect(shown[CLOSE_COLUMNS.findIndex((c) => c.key === "startedOn")]).toBe("11/12/2026");
    expect(closeStarters(buildClose([person(), karol, nelson], FROM, TO)).map((r) => r.name)).toEqual(["Karol Novo"]);
  });

  it("get a Starters sheet beside the Leavers sheet", async () => {
    const rows = buildClose([person(), karol, nelson], FROM, TO);
    const totals = closeTotals(rows);
    const built = await buildCloseWorkbook({
      periodName: "December 2026", from: FROM, to: TO, scope: "",
      rows, totals, byCrew: [{ crew: "Weekend", totals }], fileBase: "close",
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await built.xlsx.writeBuffer());
    const firstCol = (name: string) => {
      const out: string[] = [];
      wb.getWorksheet(name)!.eachRow((row) => { const v = row.getCell(1).value; if (typeof v === "string") out.push(v); });
      return out;
    };
    expect(firstCol(STARTERS_SHEET)).toContain("Karol Novo");
    expect(firstCol(STARTERS_SHEET)).not.toContain("Nelson Junior");
    expect(firstCol(LEAVERS_SHEET)).toContain("Nelson Junior");
  });
});

describe("short hours in the period", () => {
  it("adds up every negative day, and the sick and unpaid ones apart", async () => {
    const { negativeHoursByPerson } = await import("@/lib/financeClose");
    const h = negativeHoursByPerson([
      { employee_id: "a", balance_minutes: -660, absence_name: "Sickness" },
      { employee_id: "a", balance_minutes: -420, absence_name: "Unpaid Leave" },
      { employee_id: "a", balance_minutes: -30, absence_name: null },
      { employee_id: "a", balance_minutes: 240, absence_name: null },
      { employee_id: "a", balance_minutes: 0, absence_name: "Vacation" },
    ]).get("a")!;
    expect(h).toEqual({ sickHours: 11, unpaidHours: 7, negativeHours: 18.5 });
  });

  it("shows them on paper and in the CSV", () => {
    const [r] = buildClose([person({ sickHours: 11, unpaidHours: 7, negativeHours: 18.5 })], FROM, TO);
    const shown = closeDisplayValues(r, CLOSE_COLUMNS);
    const at = (k: string) => shown[CLOSE_COLUMNS.findIndex((c) => c.key === k)];
    expect(at("sickHours")).toBe("11.00");
    expect(at("unpaidHours")).toBe("7.00");
    expect(at("negativeHours")).toBe("-18.50");
    const csv = closeToCsvRows([r])[0];
    expect(csv[CLOSE_HEADERS.indexOf("Negative (h)")]).toBe(18.5);
  });

  it("brings the new columns into a choice saved before they existed", async () => {
    const { carryColumnChoice } = await import("@/lib/financeCloseColumns");
    const out = carryColumnChoice(["name", "overtimeHours"]);
    expect(out).toEqual(expect.arrayContaining(["name", "overtimeHours", "negativeHours", "sickHours", "unpaidHours"]));
  });
});
