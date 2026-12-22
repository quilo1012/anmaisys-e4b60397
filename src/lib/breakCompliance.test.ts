import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  applyFilter, auditLine, filterCounts, groupByEmployee, justificationError, limitFor, occurrenceSummary, settingError,
  type AuditRow, type ComplianceBreakRow, type Occurrence,
} from "./breakCompliance";
import { TOLERANCE_PER_BREAK_MIN, TOLERATED_BREAKS } from "./breakRule";

const row = (p: Partial<ComplianceBreakRow>): ComplianceBreakRow => ({
  employee_id: "e1", full_name: "Ana", department: "Production", work_date: "2026-12-20",
  shift_start: "2026-12-20T06:00:00Z", shift_end: "2026-12-20T18:00:00Z", effective_end: "2026-12-20T18:00:00Z",
  overtime: false, basis: "rota", allowance_min: 75, limit_min: 90, shift_used_min: 60, shift_breaks: 2, standing: "within",
  start_id: "b1", start_at: "2026-12-20T09:00:00Z", end_at: "2026-12-20T09:30:00Z",
  orig_start: "2026-12-20T09:00:00Z", orig_end: "2026-12-20T09:30:00Z",
  corrected: false, forgotten: false, minutes: 30, near_end: false, beyond_end: false, open_alerts: 0, ...p,
});

describe("By employee", () => {
  it("groups breaks into people and shifts, newest shift first, breaks in order", () => {
    const people = groupByEmployee([
      row({ start_id: "b2", start_at: "2026-12-20T12:00:00Z" }),
      row({ start_id: "b1" }),
      row({ start_id: "y1", work_date: "2026-12-19", shift_start: "2026-12-19T06:00:00Z", start_at: "2026-12-19T10:00:00Z" }),
    ]);
    expect(people).toHaveLength(1);
    expect(people[0].shifts.map((s) => s.workDate)).toEqual(["2026-12-20", "2026-12-19"]);
    expect(people[0].shifts[0].breaks.map((b) => b.start_id)).toEqual(["b1", "b2"]);
  });

  it("an overnight shift is one shift, on the day it began", () => {
    const night = { work_date: "2026-12-19", shift_start: "2026-12-19T18:00:00Z", shift_end: "2026-12-20T06:00:00Z", effective_end: "2026-12-20T06:00:00Z" };
    const people = groupByEmployee([row({ ...night, start_id: "n1", start_at: "2026-12-19T22:00:00Z" }), row({ ...night, start_id: "n2", start_at: "2026-12-20T02:00:00Z" })]);
    expect(people[0].shifts).toHaveLength(1);
    expect(people[0].shifts[0].workDate).toBe("2026-12-19");
  });

  it("puts red first, then people with open alerts, then the worst standing", () => {
    const people = groupByEmployee([
      row({ employee_id: "a", full_name: "Aaron" }),
      row({ employee_id: "z", full_name: "Zoe", standing: "over" }),
      row({ employee_id: "m", full_name: "Mia", open_alerts: 2 }),
    ]);
    expect(people.map((p) => p.full_name)).toEqual(["Zoe", "Mia", "Aaron"]);
  });

  it("counts shift-end flags and open alerts once per shift", () => {
    const people = groupByEmployee([row({ open_alerts: 1, near_end: true }), row({ start_id: "b2", open_alerts: 1, start_at: "2026-12-20T17:55:00Z" })]);
    expect(people[0].openAlerts).toBe(1);
    expect(people[0].shiftEndFlags).toBe(1);
  });
});

describe("the SQL limit is the app's limit", () => {
  const sql = readFileSync(resolve(__dirname, "../../supabase/migrations/20261220210000_break_compliance.sql"), "utf8");
  it("break_limit_min adds the same tolerance per break, up to the same number of breaks", () => {
    expect(sql).toContain(`select p_allowance + ${TOLERANCE_PER_BREAK_MIN} * least(greatest(coalesce(p_breaks, 0), 0), ${TOLERATED_BREAKS});`);
    expect(limitFor(75, 3)).toBe(90);
    expect(limitFor(75, 5)).toBe(90);
  });
});

describe("decisions", () => {
  it("need a justification", () => {
    expect(justificationError("")).toMatch(/justification is required/);
    expect(justificationError("  ok ")).toMatch(/justification is required/);
    expect(justificationError("Machine breakdown, stayed late")).toBeNull();
  });
});

const occ = (p: Partial<Occurrence>): Occurrence => ({
  id: "o", employee_id: "e1", full_name: "Ana", department: null, kind: "over_allowance", status: "open", work_date: "2026-12-20",
  shift_start: "", shift_end: "", effective_end: "", overtime: false, original: {}, latest: {}, justification: null,
  detected_at: "", decided_at: null, decided_by_name: null, corrections: 0, recent_count: 1, recurring: false, ...p,
});

describe("the supervisor dashboard's filters", () => {
  const list = [
    occ({ id: "1" }), occ({ id: "2", status: "approved_exception" }), occ({ id: "3", status: "registration_error" }),
    occ({ id: "4", status: "rejected", recurring: true }), occ({ id: "5", recurring: true }), occ({ id: "6", status: "approved_exception", recurring: true }),
  ];
  it("counts each status, and recurring only for open or rejected ones", () => {
    expect(filterCounts(list)).toEqual({ open: 2, approved_exception: 2, registration_error: 1, rejected: 1, recurring: 2 });
  });
  it("recurring lists the open and rejected occurrences of people who are a pattern", () => {
    expect(applyFilter(list, "recurring").map((o) => o.id)).toEqual(["4", "5"]);
    expect(applyFilter(list, "open").map((o) => o.id)).toEqual(["1", "5"]);
  });
});

describe("in words", () => {
  const fmt = (iso: string) => iso.slice(11, 16);
  it("an over-allowance occurrence says the minutes", () => {
    expect(occurrenceSummary("over_allowance", { used_min: 95, breaks: 3, allowance_min: 75, limit_min: 90, minutes_over: 5 }, fmt))
      .toBe("95 min of break in 3 breaks; allowance 75 min, limit 90 min (5 min over)");
  });
  it("a correction keeps the original beside the corrected time", () => {
    const a = { action: "correction", details: { field: "break_end", original_value: "2026-12-20T10:40:00Z", corrected_value: "2026-12-20T10:20:00Z" } } as unknown as AuditRow;
    expect(auditLine(a, fmt)).toBe("Corrected break end: original 10:40, corrected 10:20");
  });
  it("a decision says from and to", () => {
    expect(auditLine({ action: "decision", from_status: "open", to_status: "approved_exception", details: {} } as unknown as AuditRow, fmt)).toBe("Open → Approved exception");
  });
});

describe("settings", () => {
  it("are whole numbers inside the database's bounds", () => {
    expect(settingError("near_shift_end_min", 10)).toBeNull();
    expect(settingError("near_shift_end_min", 121)).toMatch(/0 to 120/);
    expect(settingError("recurring_threshold", 0)).toMatch(/1 to 50/);
    expect(settingError("recurring_period_days", 30.5)).toMatch(/whole number/);
  });
});

/* --------------------------------------------- the tracker's rules (BLOCO 191) ---- */
import { breakFlag, breakIndicator, flagReason, fromShiftEndLabel, runHealthOf, shiftChecks, shiftIndicator, type RunRow } from "./breakCompliance";

describe("each break against the shift end", () => {
  it("shift ends 18:00, break 18:27: outside the shift, +27 min", () => {
    const r = row({ outside_end: true, near_end: false, beyond_end: false, after_end_min: 27 });
    expect(breakFlag(r)).toBe("outside_shift");
    expect(flagReason(r)).toBe("Outside shift +27 min");
    expect(fromShiftEndLabel(27)).toBe("+27 min after shift end");
    expect(breakIndicator(r)).toBe("red");
  });
  it("a break in the last minutes of the shift is near the end: yellow", () => {
    const r = row({ outside_end: false, near_end: true, after_end_min: -6 });
    expect(breakFlag(r)).toBe("near_end");
    expect(flagReason(r)).toBe("Near shift end (6 min before)");
    expect(breakIndicator(r)).toBe("yellow");
  });
  it("a break that starts inside and ends after the end overlaps it: yellow", () => {
    const r = row({ outside_end: false, beyond_end: true, after_end_min: -40, past_end_min: 12 });
    expect(flagReason(r)).toBe("Overlaps shift end by 12 min");
    expect(breakIndicator(r)).toBe("yellow");
  });
  it("a break fully inside the shift is normal: green", () => {
    expect(breakIndicator(row({ outside_end: false, after_end_min: -500 }))).toBe("green");
    expect(fromShiftEndLabel(-500)).toBe("500 min before shift end");
  });
  it("a flag a supervisor approved leaves red, and a rejected one does not", () => {
    const approved = row({ outside_end: true, after_end_min: 27, break_occurrences: [{ id: "o", kind: "outside_shift", status: "approved_exception" }] });
    const rejected = row({ outside_end: true, after_end_min: 27, break_occurrences: [{ id: "o", kind: "outside_shift", status: "rejected" }] });
    expect(breakIndicator(approved)).toBe("green");
    expect(breakIndicator(rejected)).toBe("red");
  });
  it("reads BLOCO 190's rows (no outside_end) the old way: after the end is outside", () => {
    expect(breakFlag(row({ near_end: true, after_end_min: 27 }))).toBe("outside_shift");
  });
});

describe("the automatic checks and the indicator", () => {
  const shiftOf = (rows: ComplianceBreakRow[]) => groupByEmployee(rows)[0].shifts[0];
  it("all inside and within the allowance: every check passes, green", () => {
    const s = shiftOf([row({ outside_end: false, after_end_min: -500 })]);
    expect(shiftChecks(s).every((c) => c.result === "pass")).toBe(true);
    expect(shiftIndicator(s)).toBe("green");
  });
  it("allowance exceeded is red", () => {
    const s = shiftOf([row({ standing: "over", shift_used_min: 95, outside_end: false, after_end_min: -300 })]);
    expect(shiftChecks(s).find((c) => c.key === "allowance")!.result).toBe("fail");
    expect(shiftIndicator(s)).toBe("red");
  });
  it("past the allowance but inside the extra time is yellow", () => {
    expect(shiftIndicator(shiftOf([row({ standing: "tolerance", shift_used_min: 80, after_end_min: -300 })]))).toBe("yellow");
  });
  it("outside the shift makes the shift and the person red", () => {
    const people = groupByEmployee([row({ outside_end: true, after_end_min: 27 })]);
    expect(shiftChecks(people[0].shifts[0]).find((c) => c.key === "outside")).toMatchObject({ result: "fail", detail: "Outside shift +27 min" });
    expect(people[0].indicator).toBe("red");
  });
  it("approved overtime is listed among the checks", () => {
    const s = shiftOf([row({ overtime: true, after_end_min: -300 })]);
    expect(shiftChecks(s).find((c) => c.key === "overtime")!.detail).toBe("Shift end moved by approved overtime");
  });
});

describe("the one-off reclassification reads in words", () => {
  it("says from which kind to which", () => {
    const a = { action: "reclassified", details: { from_kind: "near_shift_end", to_kind: "outside_shift" } } as unknown as AuditRow;
    expect(auditLine(a, (x) => x)).toBe("Reclassified: Break near the shift end → Break outside the shift");
  });
});

describe("automatic decisions and decisions in bulk (BLOCO 197)", () => {
  it("an automatic decision says so in the audit", () => {
    const a = { action: "decision", from_status: "open", to_status: "approved_exception", details: { automatic: true } } as unknown as AuditRow;
    expect(auditLine(a, (x) => x)).toBe("Automatic: Open → Approved exception");
  });
  it("a bulk result reads in one line", async () => {
    const { bulkResultLine } = await import("./breakCompliance");
    expect(bulkResultLine({ decided: 4, skipped: [] }, "Approved exception")).toBe("Approved exception: 4 decided");
    expect(bulkResultLine({ decided: 3, skipped: [{ id: "x", reason: "own break" }] }, "Rejected")).toBe("Rejected: 3 decided, 1 skipped");
  });
  it("the grace is 0 to 30 minutes", () => {
    expect(settingError("auto_review_grace_min", 5)).toBeNull();
    expect(settingError("auto_review_grace_min", 31)).toMatch(/0 to 30/);
  });
});

describe("the server's 5-minute check, on screen (BLOCO 198)", () => {
  const now = new Date("2026-12-22T10:00:00Z");
  const run = (p: Partial<RunRow>): RunRow => ({ started_at: "2026-12-22T09:58:00Z", finished_at: "2026-12-22T09:58:01Z", found: 0, auto_approved: 0, alerts: 0, errors: [], ...p });
  it("healthy: when it ran and what it did", () => {
    expect(runHealthOf(run({ found: 2, auto_approved: 1, alerts: 2 }), now)).toEqual({ ok: true, text: "Automatic check ran 2 min ago: 2 new, 1 approved automatically, 2 alerts sent. It runs every 5 minutes." });
    expect(runHealthOf(run({}), now).text).toBe("Automatic check ran 2 min ago, nothing new. It runs every 5 minutes.");
  });
  it("a failed step is a red line naming the step and the error", () => {
    const h = runHealthOf(run({ errors: [{ step: "auto_review", error: "boom" }] }), now);
    expect(h).toEqual({ ok: false, text: "The last automatic check (2 min ago) had a problem in auto review: boom" });
  });
  it("more than 15 minutes without a run is a red line: the check has stopped", () => {
    expect(runHealthOf(run({ started_at: "2026-12-22T09:30:00Z" }), now)).toMatchObject({ ok: false });
    expect(runHealthOf(run({ started_at: "2026-12-22T07:50:00Z" }), now).text).toContain("has not run for 2 h 10 min");
  });
});
