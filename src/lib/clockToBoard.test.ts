import { describe, it, expect } from "vitest";
import { earlyFinishesFromClock, followsClock, type BoardDay, type ClockDay } from "@/lib/clockToBoard";

const board = (over: Partial<BoardDay> = {}): BoardDay => ({
  id: "b1", employee_id: "e1", on_date: "2026-12-05", shift: "Day", status: "assigned", left_early_at: null, ...over,
});
const clock = (start: string | null, end: string | null, over: Partial<ClockDay> = {}): ClockDay => ({
  employee_id: "e1", on_date: "2026-12-05", start_time: start, end_time: end, ...over,
});

describe("the board follows the clock on early finishes", () => {
  it("marks a day shift that clocked out at 15:00", () => {
    expect(earlyFinishesFromClock([clock("6:00", "15:00")], [board()]))
      .toEqual([{ allocationId: "b1", employeeId: "e1", onDate: "2026-12-05", leftAt: "15:00" }]);
  });

  it("leaves a normal finish alone, inside the 15-minute tolerance", () => {
    expect(earlyFinishesFromClock([clock("5:55", "17:50")], [board()])).toEqual([]);
    expect(earlyFinishesFromClock([clock("6:00", "18:10")], [board()])).toEqual([]);
  });

  it("reads a night shift across midnight", () => {
    const b = board({ shift: "Night" });
    expect(earlyFinishesFromClock([clock("18:00", "02:00")], [b])[0]?.leftAt).toBe("02:00");
    expect(earlyFinishesFromClock([clock("17:50", "05:55")], [b])).toEqual([]);
  });

  it("never overwrites what the board already says, or touches overtime, half days and absences", () => {
    const c = [clock("6:00", "12:00")];
    expect(earlyFinishesFromClock(c, [board({ left_early_at: "13:00" })])).toEqual([]);
    expect(earlyFinishesFromClock(c, [board({ status: "overtime" })])).toEqual([]);
    expect(earlyFinishesFromClock(c, [board({ overtime_request_id: "ask" })])).toEqual([]);
    expect(earlyFinishesFromClock(c, [board({ half_day: true })])).toEqual([]);
    expect(earlyFinishesFromClock(c, [board({ status: "holiday" })])).toEqual([]);
  });

  it("applies only to the Weekend crew in Production, Lab and Office", () => {
    expect(followsClock({ shift_group: "Weekend", department: "Production" })).toBe(true);
    expect(followsClock({ shift_group: "Weekend", department: "lab" })).toBe(true);
    expect(followsClock({ shift_group: "Weekend", department: "Office" })).toBe(true);
    expect(followsClock({ shift_group: "Weekend", department: "Hygiene" })).toBe(false);
    expect(followsClock({ shift_group: "Day", department: "Production" })).toBe(false);
    expect(followsClock({ shift_group: "Warehouse Weekend", department: "Warehouse" })).toBe(false);
  });

  it("needs both clock times", () => {
    expect(earlyFinishesFromClock([clock(null, "15:00")], [board()])).toEqual([]);
    expect(earlyFinishesFromClock([clock("6:00", null)], [board()])).toEqual([]);
  });
});
