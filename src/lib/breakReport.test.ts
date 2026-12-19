import { describe, it, expect } from "vitest";
import { groupReport, reportCsv, breakState, NOT_ON_BOARD, type ReportRow } from "./breakReport";

const row = (o: Partial<ReportRow>): ReportRow => ({
  work_date: "2026-12-17", shift: "Day", line: "Line 6", line_kind: "production", board_status: "assigned",
  employee_id: "a", full_name: "Ana", department: null, break_start: "2026-12-17T10:00:00Z", break_end: "2026-12-17T10:30:00Z",
  minutes: 30, start_how: "fob", end_how: "fob", start_note: null, end_note: null, allowance_min: 75, ...o,
});

describe("the break trail by date and line", () => {
  it("puts each break under the line the board had the person on that day", () => {
    const days = groupReport([
      row({ work_date: "2026-12-16", line: "Line 6" }),
      row({ work_date: "2026-12-17", line: "Gel Packing" }),
    ]);
    expect(days.map((d) => [d.date, d.lines.map((l) => l.line)])).toEqual([
      ["2026-12-17", ["Gel Packing"]],
      ["2026-12-16", ["Line 6"]],
    ]);
  });

  it("adds a person's breaks across the day, wherever they were; 5 min of tolerance per break before it is over", () => {
    // 76 min in two breaks: past the 75 but inside 75 + 10, so not over (owner's rule, 19/12/2026).
    const [inside] = groupReport([
      row({ minutes: 45 }),
      row({ line: "Line 3", minutes: 31, break_start: "2026-12-17T14:00:00Z" }),
    ]);
    expect(inside.byPerson.get("a")).toMatchObject({ totalMin: 76, breaks: 2, over: false });
    expect(inside.overPeople).toBe(0);
    // 86 min in two breaks: past 85, over.
    const [past] = groupReport([
      row({ minutes: 45 }),
      row({ line: "Line 3", minutes: 41, break_start: "2026-12-17T14:00:00Z" }),
    ]);
    expect(past.byPerson.get("a")).toMatchObject({ totalMin: 86, breaks: 2, over: true });
    expect(past.overPeople).toBe(1);
  });

  it("keeps people off the board, last, and lines in natural order", () => {
    const [day] = groupReport([
      row({ line: null, employee_id: "x" }), row({ line: "Line 10", employee_id: "y" }), row({ line: "Line 2", employee_id: "z" }),
    ]);
    expect(day.lines.map((l) => l.line)).toEqual(["Line 2", "Line 10", NOT_ON_BOARD]);
  });

  it("does not count a break nobody ended for 16 hours", () => {
    const forgotten = row({ break_end: null, minutes: 2000 });
    expect(breakState(forgotten)).toBe("forgotten");
    const [day] = groupReport([forgotten, row({ minutes: 20 })]);
    expect(day.byPerson.get("a")).toMatchObject({ totalMin: 20, forgotten: 1 });
  });

  it("exports one line per break, and a name cannot become a formula", () => {
    const csv = reportCsv([row({ full_name: "=HYPERLINK(1)" })]).split("\n");
    expect(csv[0]).toMatch(/^Date,Shift,Line,Employee/);
    expect(csv[1]).toContain(`"'=HYPERLINK(1)"`);
  });
});
