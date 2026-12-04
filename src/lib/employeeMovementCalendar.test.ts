import { describe, expect, it } from "vitest";
import {
  buildEmployeeMovementGrid,
  buildEmployeeMovements,
  employeeMovementsInMonth,
  missingEmployeeMovementDates,
  validEmployeeMovementDate,
  type EmployeeMovementPerson,
} from "./employeeMovementCalendar";

const person = (id: string, over: Partial<EmployeeMovementPerson> = {}): EmployeeMovementPerson => ({
  id,
  full_name: `Person ${id}`,
  department: "Production",
  shift_group: "Day",
  active: true,
  started_on: null,
  left_on: null,
  ...over,
});

describe("Employee starters and leavers calendar", () => {
  it("uses the recorded Started on and Left on dates, including future dates", () => {
    const events = buildEmployeeMovements([
      person("new", { full_name: "Ana", started_on: "2027-01-05" }),
      person("old", { full_name: "Bruno", active: false, started_on: "2024-02-10", left_on: "2026-12-04" }),
    ]);
    expect(events.map((e) => [e.name, e.kind, e.on])).toEqual([
      ["Bruno", "started", "2024-02-10"],
      ["Bruno", "left", "2026-12-04"],
      ["Ana", "started", "2027-01-05"],
    ]);
  });

  it("keeps a start and a leaving event when both belong to the same person and day", () => {
    const events = buildEmployeeMovements([
      person("1", { active: false, started_on: "2026-12-04", left_on: "2026-12-04" }),
    ]);
    expect(events.map((e) => e.kind)).toEqual(["started", "left"]);
    const weeks = buildEmployeeMovementGrid(new Date(2026, 11, 1), events, new Date(2026, 11, 4));
    expect(weeks.flat().find((d) => d.key === "2026-12-04")?.items).toHaveLength(2);
  });

  it("cuts the monthly totals at the month boundary even when adjacent days fill the grid", () => {
    const events = buildEmployeeMovements([
      person("nov", { started_on: "2026-11-30" }),
      person("dec", { started_on: "2026-12-01" }),
      person("jan", { started_on: "2027-01-01" }),
    ]);
    expect(employeeMovementsInMonth(events, new Date(2026, 11, 1)).map((e) => e.employeeId)).toEqual(["dec"]);
    const days = buildEmployeeMovementGrid(new Date(2026, 11, 1), events).flat();
    expect(days.find((d) => d.key === "2026-11-30")?.items).toHaveLength(1);
    expect(days.find((d) => d.key === "2027-01-01")?.items).toHaveLength(1);
  });

  it("does not turn missing or impossible dates into calendar entries", () => {
    expect(validEmployeeMovementDate("2026-02-29")).toBeNull();
    expect(validEmployeeMovementDate("2028-02-29")).toBe("2028-02-29");
    const people = [
      person("active", { started_on: null }),
      person("invalid", { started_on: "2026-02-31" }),
      person("left", { active: false, left_on: null }),
    ];
    expect(buildEmployeeMovements(people)).toEqual([]);
    expect(missingEmployeeMovementDates(people)).toEqual({ starts: 2, leavings: 1 });
  });
});
