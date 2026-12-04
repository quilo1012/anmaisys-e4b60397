import { endOfMonth, format, startOfMonth } from "date-fns";
import { buildEmployeeMovements, validEmployeeMovementDate, type EmployeeMovementPerson } from "./employeeMovementCalendar";

export interface StaffShiftChange { employee_id: string; shift_group: string | null; effective_from: string }
export interface StaffShiftTotals { shift: string; opening: number; starters: number; leavers: number; closing: number; current: number }

/** Use the dated crew where recorded; never turn a future crew change into today's crew. */
export function staffShiftOn(person: EmployeeMovementPerson, date: string, history: readonly StaffShiftChange[]) {
  const held = history.filter((h) => h.employee_id === person.id && h.effective_from <= date)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
  return (held ? held.shift_group : person.shift_group) || "No shift recorded";
}

export function buildStaffMonthlyReport(people: readonly EmployeeMovementPerson[], anchor: Date, today: string, history: readonly StaffShiftChange[] = []) {
  const first = format(startOfMonth(anchor), "yyyy-MM-dd");
  const last = format(endOfMonth(anchor), "yyyy-MM-dd");
  const rows = new Map<string, StaffShiftTotals>();
  const row = (shift: string) => {
    let found = rows.get(shift);
    if (!found) { found = { shift, opening: 0, starters: 0, leavers: 0, closing: 0, current: 0 }; rows.set(shift, found); }
    return found;
  };
  let incomplete = 0;
  for (const person of people) {
    const start = validEmployeeMovementDate(person.started_on);
    const left = validEmployeeMovementDate(person.left_on);
    if (!start || (!person.active && !left) || (start && left && left < start)) incomplete++;
    if (person.active && (!start || start <= today) && (!left || left >= today)) row(staffShiftOn(person, today, history)).current++;
    // Historical staff totals use complete recorded employment intervals only.
    if (!start || (!person.active && !left) || (left && left < start)) continue;
    if (start < first && (!left || left >= first)) row(staffShiftOn(person, first, history)).opening++;
    // Closing is after all leaving events on the final day, not attendance that day.
    if (start <= last && (!left || left > last)) row(staffShiftOn(person, last, history)).closing++;
  }
  const movements = buildEmployeeMovements(people).filter((e) => e.on >= first && e.on <= last)
    .map((e) => ({ ...e, shift: staffShiftOn(people.find((p) => p.id === e.employeeId) ?? { id: e.employeeId, full_name: e.name, shift_group: e.shift, department: e.department, active: false, started_on: null, left_on: null }, e.on, history) }));
  for (const event of movements) row(event.shift)[event.kind === "started" ? "starters" : "leavers"]++;
  const shifts = [...rows.values()].sort((a, b) => a.shift === "No shift recorded" ? 1 : b.shift === "No shift recorded" ? -1 : a.shift.localeCompare(b.shift));
  const totals = shifts.reduce((sum, r) => ({ ...sum, opening: sum.opening + r.opening, starters: sum.starters + r.starters, leavers: sum.leavers + r.leavers, closing: sum.closing + r.closing, current: sum.current + r.current }), { shift: "All shifts", opening: 0, starters: 0, leavers: 0, closing: 0, current: 0 });
  return { first, last, shifts, totals, movements, incomplete };
}