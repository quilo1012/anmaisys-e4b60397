import { describe, expect, it } from "vitest";
import { codeLabel, countBy, hoursLabel, matchesFilter, matchesSearch, normaliseRows, sortRows, STATE_TONE } from "./productionAttendance";

const base = { employee_id: "a", full_name: "Ana", department: "Production", code: "1203", code_kind: "timemoto", state: "off",
  since: null, clock_in_at: null, clock_out_at: null, breaks: [], break_min: 0, worked_min: null, on_holiday: false,
  due_today: false, shift_start: null, shift_end: null, missing: null, reminder_at: null };

describe("Production board", () => {
  it("keeps the office's colours: green working, orange break, red off, blue holiday", () => {
    expect(STATE_TONE).toEqual({ in: "green", break: "orange", off: "red", holiday: "blue" });
  });

  it("makes anything unexpected from the server safe", () => {
    const [r] = normaliseRows([{ ...base, state: "weird", missing: "nonsense", breaks: null, code_kind: "x" }]);
    expect(r.state).toBe("off");
    expect(r.missing).toBeNull();
    expect(r.breaks).toEqual([]);
    expect(r.code_kind).toBeNull();
    expect(normaliseRows(null)).toEqual([]);
  });

  it("counts, filters and searches by name or code", () => {
    const rows = normaliseRows([
      { ...base, employee_id: "1", full_name: "Bea", state: "in" },
      { ...base, employee_id: "2", full_name: "Cid", state: "break" },
      { ...base, employee_id: "3", full_name: "Dan", state: "holiday", on_holiday: true },
      { ...base, employee_id: "4", full_name: "Eve", state: "off", missing: "no_clock_in", code: "991" },
    ]);
    expect(countBy(rows)).toEqual({ all: 4, in: 1, break: 1, off: 1, holiday: 1, action: 1 });
    expect(rows.filter((r) => matchesFilter(r, "action")).map((r) => r.full_name)).toEqual(["Eve"]);
    expect(rows.filter((r) => matchesSearch(r, "99")).map((r) => r.full_name)).toEqual(["Eve"]);
    expect(rows.filter((r) => matchesSearch(r, "cid")).map((r) => r.full_name)).toEqual(["Cid"]);
  });

  it("puts what needs action first, then breaks, working, holiday, not working", () => {
    const rows = normaliseRows([
      { ...base, employee_id: "1", full_name: "Zed", state: "off" },
      { ...base, employee_id: "2", full_name: "Amy", state: "holiday" },
      { ...base, employee_id: "3", full_name: "Bob", state: "in" },
      { ...base, employee_id: "4", full_name: "Cal", state: "break" },
      { ...base, employee_id: "5", full_name: "Yan", state: "off", missing: "no_code" },
    ]);
    expect(sortRows(rows).map((r) => r.full_name)).toEqual(["Yan", "Cal", "Bob", "Amy", "Zed"]);
  });

  it("labels hours and codes", () => {
    expect(hoursLabel(425)).toBe("7h 05m");
    expect(hoursLabel(45)).toBe("45m");
    expect(hoursLabel(null)).toBe("—");
    expect(codeLabel({ code: "1203", code_kind: "timemoto" })).toBe("ID 1203");
    expect(codeLabel({ code: "0012", code_kind: "fob" })).toBe("FOB 0012");
    expect(codeLabel({ code: null, code_kind: null })).toBe("No code");
  });
});
