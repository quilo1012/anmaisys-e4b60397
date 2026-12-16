/**
 * A holiday can be three quarters of a day. Vacation is the shift's hours times the
 * portion: 12 h shift → half day 6 h, ¾ day 9 h, so the hours worked are 6 and 3.
 */
import { describe, it, expect } from "vitest";
import { holidayPortion, portionLabel } from "@/lib/halfDay";
import { allocationHours } from "@/lib/headcountHours";
import { shiftWindow } from "@/lib/boardOvertime";
import type { Allocation } from "@/hooks/useHeadcount";

const alloc = (over: Partial<Allocation> = {}): Allocation => ({
  id: "a", on_date: "2026-12-05", shift: "Day", employee_id: "e", area_id: "l1",
  status: "assigned", half_day: false, left_early_at: null, arrived_late_at: null, ...over,
} as Allocation);

describe("three-quarter-day holiday", () => {
  it("reads the portion, a half when nothing says otherwise", () => {
    expect(holidayPortion(alloc())).toBe(0);
    expect(holidayPortion(alloc({ half_day: true }))).toBe(0.5);
    expect(holidayPortion(alloc({ half_day: true, holiday_portion: 0.75 }))).toBe(0.75);
    // A portion without the part-day switch is not a holiday at all.
    expect(holidayPortion(alloc({ holiday_portion: 0.75 }))).toBe(0);
    expect(portionLabel(0.75)).toBe("¾ day");
    expect(portionLabel(0.5)).toBe("½ day");
  });

  it("counts the hours worked as the rest of the 12-hour shift", () => {
    expect(allocationHours(alloc(), "Day")).toBe(12);
    expect(allocationHours(alloc({ half_day: true }), "Day")).toBe(6);
    expect(allocationHours(alloc({ half_day: true, holiday_portion: 0.75 }), "Day")).toBe(3);
  });

  it("books a quarter of the shift on the board's clock", () => {
    expect(shiftWindow(alloc({ half_day: true, holiday_portion: 0.75 }), "Day")).toEqual([360, 540]);
    expect(shiftWindow(alloc({ half_day: true }), "Day")).toEqual([360, 720]);
  });
});
