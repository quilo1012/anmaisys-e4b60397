import { describe, expect, it } from "vitest";
import { buildStaffMonthlyReport } from "./staffMonthlyReport";
import type { EmployeeMovementPerson } from "./employeeMovementCalendar";
const person = (id: string, patch: Partial<EmployeeMovementPerson> = {}): EmployeeMovementPerson => ({ id, full_name: id, department: "Production", shift_group: "Day", active: true, started_on: "2026-01-01", left_on: null, ...patch });
const month = new Date(2026, 11, 1);
describe("Monthly staff by shift", () => {
  it("counts admissions and leavers only within the selected month and totals each shift", () => {
    const report = buildStaffMonthlyReport([person("old"), person("new", { started_on: "2026-12-01", shift_group: "Night" }), person("left", { active: false, left_on: "2026-12-31" }), person("future", { started_on: "2027-01-01" })], month, "2026-12-04");
    expect(report.totals).toEqual({ shift: "All shifts", opening: 2, starters: 1, leavers: 1, closing: 2, current: 2 });
    expect(report.shifts.find((r) => r.shift === "Night")).toEqual({ shift: "Night", opening: 0, starters: 1, leavers: 0, closing: 1, current: 1 });
  });
  it("keeps unknown employment dates out of historical totals without inventing events", () => {
    const report = buildStaffMonthlyReport([person("missing", { started_on: null }), person("undated leaver", { active: false }), person("invalid", { started_on: "2026-02-31" })], month, "2026-12-04");
    expect(report.incomplete).toBe(3);
    expect(report.totals.opening).toBe(0);
    expect(report.totals.closing).toBe(0);
    expect(report.totals.current).toBe(2);
    expect(report.movements).toEqual([]);
  });
  it("uses dated shifts for month totals and events, not a future Weekend change", () => {
    const report = buildStaffMonthlyReport([person("Karoline", { shift_group: "Weekend" })], month, "2026-12-04", [{ employee_id: "Karoline", shift_group: "Weekend", effective_from: "2026-12-05" }, { employee_id: "Karoline", shift_group: "Day", effective_from: "2026-01-01" }]);
    expect(report.shifts.find((r) => r.shift === "Day")?.current).toBe(1);
    expect(report.shifts.find((r) => r.shift === "Weekend")?.closing).toBe(1);
    expect(report.totals.starters).toBe(0);
    expect(report.totals.leavers).toBe(0);
  });
  it("retains both events for a same-day starter and leaver without adding closing staff", () => {
    const report = buildStaffMonthlyReport([person("short", { active: false, started_on: "2026-12-04", left_on: "2026-12-04" })], month, "2026-12-04");
    expect([report.totals.starters, report.totals.leavers, report.totals.closing]).toEqual([1, 1, 0]);
  });
});