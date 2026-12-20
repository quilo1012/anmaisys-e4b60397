import { describe, it, expect } from "vitest";
import {
  assessCompliance, effectiveShift, timingFlag, latestReviews, allowanceKey, breakKey, automaticChecks,
  DEFAULT_COMPLIANCE, type ShiftWindowRow, type ReviewRow,
} from "./breakCompliance";
import type { ReportRow } from "./breakReport";

// December: London is on GMT, so London time = UTC.
const at = (d: string, hm: string) => `${d}T${hm}:00.000Z`;
const NOW = new Date(at("2026-12-20", "20:00"));

function row(over: Partial<ReportRow & { start_id: string }> = {}): ReportRow & { start_id: string } {
  return {
    work_date: "2026-12-19", shift: "Day", line: "Line 1", line_kind: null, board_status: "assigned",
    employee_id: "daniel", full_name: "Daniel", department: "Production",
    break_start: at("2026-12-19", "15:00"), break_end: at("2026-12-19", "15:20"), minutes: 20,
    start_how: "fob", end_how: "fob", start_note: null, end_note: null, allowance_min: 75,
    start_id: "p1", ...over,
  };
}

const dayShift: ShiftWindowRow = {
  employee_id: "daniel", work_date: "2026-12-19",
  rota_start: at("2026-12-19", "06:00"), rota_end: at("2026-12-19", "18:00"),
  overtime_start: null, overtime_end: null,
};

describe("timingFlag", () => {
  const shift = effectiveShift(dayShift);
  it("a break at 15:00 on a shift to 18:00 is normal", () => {
    expect(timingFlag(row(), shift, 10, NOW)).toBeNull();
  });
  it("a break at 17:55 is near shift end", () => {
    const r = row({ break_start: at("2026-12-19", "17:55"), break_end: at("2026-12-19", "17:59"), minutes: 4 });
    expect(timingFlag(r, shift, 10, NOW)).toEqual({ kind: "near_shift_end", minutesFromShift: 5 });
  });
  it("Daniel's break at 18:27 after a shift ending 18:00 is outside shift, +27 min", () => {
    const r = row({ break_start: at("2026-12-19", "18:27"), break_end: at("2026-12-19", "18:40"), minutes: 13 });
    expect(timingFlag(r, shift, 10, NOW)).toEqual({ kind: "outside_shift", minutesFromShift: 27 });
  });
  it("a break from 17:50 to 18:20 overlaps the shift end", () => {
    const r = row({ break_start: at("2026-12-19", "17:50"), break_end: at("2026-12-19", "18:20"), minutes: 30 });
    expect(timingFlag(r, shift, 10, NOW)).toEqual({ kind: "overlaps_shift_end", minutesFromShift: 20 });
  });
  it("a break before the shift starts is flagged", () => {
    const r = row({ break_start: at("2026-12-19", "05:40"), break_end: at("2026-12-19", "05:50") });
    expect(timingFlag(r, shift, 10, NOW)?.kind).toBe("before_shift");
  });
  it("with no rota times there is nothing to check against", () => {
    expect(timingFlag(row({ break_start: at("2026-12-19", "23:00") }), effectiveShift(undefined), 10, NOW)).toBeNull();
  });
  it("a night shift crossing midnight keeps its 02:00 break inside", () => {
    const night = effectiveShift({ ...dayShift, rota_start: at("2026-12-19", "18:00"), rota_end: at("2026-12-20", "06:00") });
    const r = row({ break_start: at("2026-12-20", "02:00"), break_end: at("2026-12-20", "02:20") });
    expect(timingFlag(r, night, 10, NOW)).toBeNull();
  });
});

describe("booked overtime extends the shift", () => {
  it("a break at 18:27 inside overtime to 20:00 is not outside", () => {
    const shift = effectiveShift({ ...dayShift, overtime_start: at("2026-12-19", "18:00"), overtime_end: at("2026-12-19", "20:00") });
    expect(shift.extendedByOvertime).toBe(true);
    const r = row({ break_start: at("2026-12-19", "18:27"), break_end: at("2026-12-19", "18:40") });
    expect(timingFlag(r, shift, 10, NOW)).toBeNull();
  });
});

describe("assessCompliance", () => {
  const settings = DEFAULT_COMPLIANCE;
  const late = row({ start_id: "late", break_start: at("2026-12-19", "18:27"), break_end: at("2026-12-19", "18:40"), minutes: 13 });

  it("all inside the rules is green", () => {
    const [d] = assessCompliance([row()], [dayShift], [], settings, NOW, "2026-12-20");
    expect(d.compliance).toBe("green");
    expect(d.occurrences).toEqual([]);
  });

  it("an outside-shift break turns the employee red", () => {
    const [d] = assessCompliance([row(), late], [dayShift], [], settings, NOW, "2026-12-20");
    expect(d.compliance).toBe("red");
    expect(d.occurrences.map((o) => [o.kind, o.minutesFromShift, o.status])).toEqual([["outside_shift", 27, "open"]]);
  });

  it("an approved exception leaves red but stays in the history", () => {
    const review: ReviewRow = {
      id: "r1", employee_id: "daniel", work_date: "2026-12-19", occurrence_key: breakKey(late, "outside_shift"),
      kind: "outside_shift", status: "approved", justification: "Stayed to finish the batch",
      reviewed_by: "sup", reviewer_name: "Supervisor", reviewed_at: "2026-12-19T19:00:00Z",
    };
    const [d] = assessCompliance([row(), late], [dayShift], [review], settings, NOW, "2026-12-20");
    expect(d.compliance).toBe("green");
    expect(d.occurrences).toHaveLength(1);
    expect(d.occurrences[0].status).toBe("approved");
  });

  it("the newest review counts", () => {
    const base = { id: "a", employee_id: "daniel", work_date: "2026-12-19", occurrence_key: "k", kind: "outside_shift", justification: "x", reviewed_by: "s", reviewer_name: "S" };
    const m = latestReviews([
      { ...base, id: "a", status: "approved", reviewed_at: "2026-12-19T19:00:00Z" },
      { ...base, id: "b", status: "rejected", reviewed_at: "2026-12-19T20:00:00Z" },
    ]);
    expect(m.get("k")?.status).toBe("rejected");
  });

  it("past the allowance and the tolerance is allowance exceeded; inside the tolerance is amber", () => {
    const one = row({ minutes: 78, break_end: at("2026-12-19", "16:18") });
    expect(assessCompliance([one], [dayShift], [], settings, NOW, "2026-12-20")[0].occurrences[0].kind).toBe("allowance_tolerance");
    const big = row({ minutes: 90, break_end: at("2026-12-19", "16:30") });
    const [d] = assessCompliance([big], [dayShift], [], settings, NOW, "2026-12-20");
    expect(d.occurrences[0].kind).toBe("allowance_exceeded");
    expect(d.occurrences[0].key).toBe(allowanceKey("daniel", "2026-12-19"));
    expect(d.compliance).toBe("red");
  });

  it("3 occurrences in 30 days is a recurring pattern; registration errors do not count", () => {
    const days = ["2026-12-10", "2026-12-15", "2026-12-19"];
    const rows = days.map((d, i) => row({ start_id: `s${i}`, work_date: d, break_start: at(d, "18:30"), break_end: at(d, "18:40") }));
    const wins = days.map((d) => ({ ...dayShift, work_date: d, rota_start: at(d, "06:00"), rota_end: at(d, "18:00") }));
    expect(assessCompliance(rows, wins, [], settings, NOW, "2026-12-20")[0].recurring).toBe(true);
    const err: ReviewRow = {
      id: "e", employee_id: "daniel", work_date: "2026-12-10", occurrence_key: breakKey(rows[0], "outside_shift"),
      kind: "outside_shift", status: "registration_error", justification: "Wrong FOB", reviewed_by: "s", reviewer_name: "S",
      reviewed_at: "2026-12-11T09:00:00Z",
    };
    expect(assessCompliance(rows, wins, [err], settings, NOW, "2026-12-20")[0].recurring).toBe(false);
  });

  it("the automatic checks spell out Daniel's case", () => {
    const [d] = assessCompliance([late], [dayShift], [], settings, NOW, "2026-12-20");
    const hm = (x: Date | string) => new Date(x).toISOString().slice(11, 16);
    expect(automaticChecks(d.occurrences[0], hm)).toEqual(expect.arrayContaining([
      "Shift end: 18:00", "Break start: 18:27", "Difference: 27 min after shift end", "Flag: Outside shift",
    ]));
  });
});
