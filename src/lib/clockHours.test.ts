import { describe, it, expect } from "vitest";
import { boardVsClock, clockShifts, forgottenClockOuts, hoursLabel, londonDay } from "@/lib/clockHours";
import type { Punch } from "@/lib/punches";

let n = 0;
const p = (employee_id: string, kind: string, punched_at: string, source = "kiosk"): Punch =>
  ({ id: `p${String(++n).padStart(4, "0")}`, employee_id, kind, punched_at, source } as Punch);

describe("clockShifts", () => {
  it("a day shift: clock in, two breaks, clock out", () => {
    const [s] = clockShifts([
      p("a", "clock_in", "2026-12-21T06:00:00Z"),
      p("a", "break_start", "2026-12-21T09:00:00Z"),
      p("a", "break_end", "2026-12-21T09:15:00Z"),
      p("a", "break_start", "2026-12-21T12:00:00Z"),
      p("a", "break_end", "2026-12-21T12:45:00Z"),
      p("a", "clock_out", "2026-12-21T18:00:00Z"),
    ], new Date("2026-12-21T20:00:00Z"));
    expect(s).toMatchObject({ day: "2026-12-21", breaks: 2, break_min: 60, worked_min: 11 * 60, status: "done", corrected_out: false });
  });

  it("a night shift belongs to the day it started, in London time", () => {
    const [s] = clockShifts([
      p("a", "clock_in", "2026-12-21T18:00:00Z"),
      p("a", "clock_out", "2026-12-22T06:00:00Z"),
    ], new Date("2026-12-22T07:00:00Z"));
    expect(s.day).toBe("2026-12-21");
    expect(s.worked_min).toBe(12 * 60);
  });

  it("London summer time: 23:30 UTC on 30 June is 1 July in London", () => {
    expect(londonDay("2026-06-30T23:30:00Z")).toBe("2026-07-01");
  });

  it("still at work: hours run to now, an open break to now as well", () => {
    const [s] = clockShifts([
      p("a", "clock_in", "2026-12-21T06:00:00Z"),
      p("a", "break_start", "2026-12-21T09:00:00Z"),
    ], new Date("2026-12-21T09:20:00Z"));
    expect(s).toMatchObject({ status: "at_work", clock_out: null, breaks: 1, break_min: 20, worked_min: 3 * 60 });
  });

  it("a break left open at clock out is counted to the clock out", () => {
    const [s] = clockShifts([
      p("a", "clock_in", "2026-12-21T06:00:00Z"),
      p("a", "break_start", "2026-12-21T17:30:00Z"),
      p("a", "clock_out", "2026-12-21T18:00:00Z"),
    ], new Date("2026-12-21T19:00:00Z"));
    expect(s.break_min).toBe(30);
    expect(s.worked_min).toBe(12 * 60 - 30);
  });

  it("a second clock in without a clock out closes the first as no clock out, with no hours", () => {
    const shifts = clockShifts([
      p("a", "clock_in", "2026-12-20T06:00:00Z"),
      p("a", "clock_in", "2026-12-21T06:00:00Z"),
      p("a", "clock_out", "2026-12-21T18:00:00Z"),
    ], new Date("2026-12-21T19:00:00Z"));
    expect(shifts.map((s) => [s.day, s.status, s.worked_min])).toEqual([["2026-12-20", "no_clock_out", 0], ["2026-12-21", "done", 720]]);
  });

  it("open for more than 16 hours is a missed clock out, not a shift still going", () => {
    const [s] = clockShifts([p("a", "clock_in", "2026-12-21T06:00:00Z")], new Date("2026-12-21T22:01:00Z"));
    expect(s.status).toBe("no_clock_out");
    expect(s.worked_min).toBe(0);
  });

  it("breaks with no clock in (breaks-only days) are not hours", () => {
    expect(clockShifts([
      p("a", "break_start", "2026-12-21T09:00:00Z"),
      p("a", "break_end", "2026-12-21T09:15:00Z"),
    ], new Date("2026-12-21T10:00:00Z"))).toEqual([]);
  });

  it("marks a clock out entered by an admin", () => {
    const [s] = clockShifts([
      p("a", "clock_in", "2026-12-21T06:00:00Z"),
      p("a", "clock_out", "2026-12-21T18:00:00Z", "admin"),
    ], new Date("2026-12-21T19:00:00Z"));
    expect(s.corrected_out).toBe(true);
  });

  it("a duplicate break start does not count twice", () => {
    const [s] = clockShifts([
      p("a", "clock_in", "2026-12-21T06:00:00Z"),
      p("a", "break_start", "2026-12-21T09:00:00Z"),
      p("a", "break_start", "2026-12-21T09:05:00Z"),
      p("a", "break_end", "2026-12-21T09:15:00Z"),
      p("a", "clock_out", "2026-12-21T10:00:00Z"),
    ], new Date("2026-12-21T11:00:00Z"));
    expect(s).toMatchObject({ breaks: 1, break_min: 15, worked_min: 4 * 60 - 15 });
  });
});

describe("forgottenClockOuts", () => {
  const shifts = clockShifts([
    p("day8", "clock_in", "2026-12-21T06:00:00Z"),
    p("day12", "clock_in", "2026-12-21T06:00:00Z"),
    p("gone", "clock_in", "2026-12-21T06:00:00Z"),
    p("gone", "clock_out", "2026-12-21T14:00:00Z"),
  ], new Date("2026-12-21T14:31:00Z"));
  it("past their rota's length plus 30 minutes; 12 hours when there is no rota", () => {
    const late = forgottenClockOuts(shifts, new Date("2026-12-21T14:31:00Z"), (id) => (id === "day8" ? 8 : null));
    expect(late.map((s) => s.employee_id)).toEqual(["day8"]);
  });
  it("includes a shift already past the open limit", () => {
    const s = clockShifts([p("x", "clock_in", "2026-12-20T06:00:00Z")], new Date("2026-12-21T06:00:00Z"));
    expect(forgottenClockOuts(s, new Date("2026-12-21T06:00:00Z"), () => 12)).toHaveLength(1);
  });
});

describe("boardVsClock", () => {
  it("expected and not clocked in; clocked in and not on the board; sick and holiday are not expected", () => {
    const shifts = clockShifts([
      p("ana", "clock_in", "2026-12-21T06:00:00Z"),
      p("abner", "clock_in", "2026-12-21T06:00:00Z"),
    ], new Date("2026-12-21T07:00:00Z"));
    const r = boardVsClock([
      { employee_id: "ana", status: "assigned" },
      { employee_id: "bia", status: "overtime" },
      { employee_id: "caio", status: "sick" },
      { employee_id: "duda", status: "holiday" },
    ], shifts);
    expect(r.notClockedIn).toEqual(["bia"]);
    expect(r.notOnBoard).toEqual(["abner"]);
  });
});

it("hoursLabel", () => {
  expect(hoursLabel(485)).toBe("8h05");
  expect(hoursLabel(0)).toBe("0h00");
  expect(hoursLabel(null)).toBe("—");
});
