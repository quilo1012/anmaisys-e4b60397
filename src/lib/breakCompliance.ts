import { breakStanding } from "./breakRule";
import { breakState, countedMinutes, type ReportRow } from "./breakReport";

/**
 * Break compliance by employee (BLOCO 190, owner's request 20/12/2026).
 *
 * Every break is checked against the shift it belongs to (`breaks_shift_windows`: the
 * rota, extended by overtime the person was booked for), and every shift against the
 * break allowance, with the same rule as every other break screen (`breakRule`).
 *
 *   Normal              the break is wholly inside the shift
 *   Near shift end      it starts in the shift's last N minutes (amber)
 *   Overlaps shift end  it starts inside the shift and runs past its end (amber)
 *   Outside shift       it starts after the shift ended: "+27 min" (red)
 *   Before shift        it starts before the shift began (red)
 *   In tolerance        the shift's breaks are past the allowance, inside the tolerance (amber)
 *   Allowance exceeded  past the allowance and the tolerance (red)
 *
 * Nothing here blocks or writes anything. A supervisor's review (`break_occurrence_reviews`,
 * newest per occurrence counts) decides whether an occurrence still counts towards the
 * colour: Approved exception and Registration error leave it, Rejected keeps it red.
 * Every occurrence, reviewed or not, stays in the history.
 */

export interface ShiftWindowRow {
  employee_id: string;
  work_date: string;
  rota_start: string | null;
  rota_end: string | null;
  overtime_start: string | null;
  overtime_end: string | null;
}

export type ReviewStatus = "approved" | "registration_error" | "rejected";

export interface ReviewRow {
  id: string;
  employee_id: string;
  work_date: string;
  occurrence_key: string;
  kind: string;
  status: ReviewStatus;
  justification: string;
  reviewed_by: string;
  reviewer_name: string;
  reviewed_at: string;
}

export interface ComplianceSettings {
  nearShiftEndMin: number;
  recurringCount: number;
  recurringDays: number;
}

export const DEFAULT_COMPLIANCE: ComplianceSettings = { nearShiftEndMin: 10, recurringCount: 3, recurringDays: 30 };

export type FlagKind =
  | "before_shift" | "outside_shift" | "overlaps_shift_end" | "near_shift_end"
  | "allowance_tolerance" | "allowance_exceeded";

export type Severity = "amber" | "red";
export type Compliance = "green" | "amber" | "red";

export const FLAG_LABEL: Record<FlagKind, string> = {
  before_shift: "Before shift start",
  outside_shift: "Outside shift",
  overlaps_shift_end: "Overlaps shift end",
  near_shift_end: "Near shift end",
  allowance_tolerance: "In tolerance",
  allowance_exceeded: "Allowance exceeded",
};

export const FLAG_SEVERITY: Record<FlagKind, Severity> = {
  before_shift: "red",
  outside_shift: "red",
  overlaps_shift_end: "amber",
  near_shift_end: "amber",
  allowance_tolerance: "amber",
  allowance_exceeded: "red",
};

export const REVIEW_LABEL: Record<ReviewStatus | "open", string> = {
  open: "Open",
  approved: "Approved exception",
  registration_error: "Registration error",
  rejected: "Rejected",
};

/** The shift a working day ran to: the rota, stretched by booked overtime either side. */
export interface EffectiveShift { start: Date | null; end: Date | null; extendedByOvertime: boolean; fromRota: boolean }

export function effectiveShift(w: ShiftWindowRow | undefined): EffectiveShift {
  if (!w) return { start: null, end: null, extendedByOvertime: false, fromRota: false };
  const d = (s: string | null) => (s ? new Date(s) : null);
  const rs = d(w.rota_start), re = d(w.rota_end), os = d(w.overtime_start), oe = d(w.overtime_end);
  const starts = [rs, os].filter((x): x is Date => !!x);
  const ends = [re, oe].filter((x): x is Date => !!x);
  const start = starts.length ? new Date(Math.min(...starts.map((x) => x.getTime()))) : null;
  const end = ends.length ? new Date(Math.max(...ends.map((x) => x.getTime()))) : null;
  const extendedByOvertime = !!oe && (!re || oe.getTime() > re.getTime() || (!!os && !!rs && os.getTime() < rs.getTime()));
  return { start, end, extendedByOvertime, fromRota: !!rs && !!re };
}

export interface Occurrence {
  key: string;
  kind: FlagKind;
  severity: Severity;
  employee_id: string;
  work_date: string;
  /** The break, for a break flag; the shift's last break, for an allowance flag. */
  row: ReportRow;
  shift: EffectiveShift;
  /** Minutes the break started after the shift's end (outside), or before its start. */
  minutesFromShift: number | null;
  usedMin: number;
  allowanceMin: number;
  review: ReviewRow | null;
  status: ReviewStatus | "open";
  /** Still counts towards the colour: open or rejected. */
  counts: boolean;
}

const MIN = 60_000;
const minutesBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / MIN);

/** The flag for one break's timing against its shift, or null when it sat inside it. */
export function timingFlag(
  row: ReportRow, shift: EffectiveShift, nearShiftEndMin: number, now: Date,
): { kind: FlagKind; minutesFromShift: number | null } | null {
  if (!shift.start || !shift.end) return null;
  const start = new Date(row.break_start);
  if (start.getTime() >= shift.end.getTime()) return { kind: "outside_shift", minutesFromShift: minutesBetween(shift.end, start) };
  if (start.getTime() < shift.start.getTime()) return { kind: "before_shift", minutesFromShift: minutesBetween(start, shift.start) };
  // A forgotten end says nothing about when the break really ended.
  const state = breakState(row);
  const end = row.break_end ? new Date(row.break_end) : state === "running" ? now : null;
  if (end && end.getTime() > shift.end.getTime()) return { kind: "overlaps_shift_end", minutesFromShift: minutesBetween(shift.end, end) };
  if (nearShiftEndMin > 0 && shift.end.getTime() - start.getTime() <= nearShiftEndMin * MIN) {
    return { kind: "near_shift_end", minutesFromShift: minutesBetween(start, shift.end) };
  }
  return null;
}

export const breakKey = (row: ReportRow & { start_id?: string | null }, kind: FlagKind) =>
  `${row.start_id ?? `${row.employee_id}:${row.break_start}`}:${kind}`;
export const allowanceKey = (employeeId: string, workDate: string) => `${employeeId}:${workDate}:allowance`;

/** The newest review of each occurrence. */
export function latestReviews(reviews: readonly ReviewRow[]): Map<string, ReviewRow> {
  const m = new Map<string, ReviewRow>();
  for (const r of reviews) {
    const cur = m.get(r.occurrence_key);
    if (!cur || r.reviewed_at > cur.reviewed_at) m.set(r.occurrence_key, r);
  }
  return m;
}

export interface EmployeeCompliance {
  employee_id: string;
  full_name: string;
  department: string | null;
  compliance: Compliance;
  breaks: number;
  occurrences: Occurrence[];
  /** Open or rejected, i.e. still needing attention. */
  needingAttention: number;
  /** Occurrences (not registration errors) in the last `recurringDays`. */
  recentCount: number;
  recurring: boolean;
  /** Shift days with at least one break, newest first, with their rows. */
  days: { work_date: string; shift: EffectiveShift; rows: ReportRow[]; usedMin: number; allowanceMin: number }[];
}

type Row = ReportRow & { start_id?: string | null };

/**
 * Every employee with breaks in the range, their occurrences and their colour.
 * `today` is the London date the recurring window counts back from.
 */
export function assessCompliance(
  rows: readonly Row[],
  windows: readonly ShiftWindowRow[],
  reviews: readonly ReviewRow[],
  settings: ComplianceSettings,
  now: Date,
  today: string,
): EmployeeCompliance[] {
  const win = new Map(windows.map((w) => [`${w.employee_id}|${w.work_date}`, w]));
  const latest = latestReviews(reviews);
  const byEmp = new Map<string, Row[]>();
  for (const r of rows) byEmp.set(r.employee_id, [...(byEmp.get(r.employee_id) ?? []), r]);

  const since = shiftDate(today, -(settings.recurringDays - 1));
  const out: EmployeeCompliance[] = [];
  for (const [employee_id, list] of byEmp) {
    const occurrences: Occurrence[] = [];
    const byDay = new Map<string, Row[]>();
    for (const r of list) byDay.set(r.work_date, [...(byDay.get(r.work_date) ?? []), r]);
    const days: EmployeeCompliance["days"] = [];

    for (const [work_date, dayRows] of [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
      const sorted = [...dayRows].sort((a, b) => a.break_start.localeCompare(b.break_start));
      const shift = effectiveShift(win.get(`${employee_id}|${work_date}`));
      const allowanceMin = sorted[0].allowance_min;
      let usedMin = 0;
      const make = (key: string, kind: FlagKind, row: Row, minutesFromShift: number | null): Occurrence => {
        const review = latest.get(key) ?? null;
        const status = review?.status ?? "open";
        return {
          key, kind, severity: FLAG_SEVERITY[kind], employee_id, work_date, row, shift, minutesFromShift,
          usedMin, allowanceMin, review, status, counts: status === "open" || status === "rejected",
        };
      };
      for (const r of sorted) {
        usedMin += countedMinutes(r);
        const t = timingFlag(r, shift, settings.nearShiftEndMin, now);
        if (t) occurrences.push(make(breakKey(r, t.kind), t.kind, r, t.minutesFromShift));
      }
      const standing = breakStanding(usedMin, allowanceMin, sorted.length);
      if (standing !== "within") {
        const kind: FlagKind = standing === "over" ? "allowance_exceeded" : "allowance_tolerance";
        occurrences.push(make(allowanceKey(employee_id, work_date), kind, sorted[sorted.length - 1], null));
      }
      days.push({ work_date, shift, rows: sorted, usedMin, allowanceMin });
    }

    occurrences.sort((a, b) => b.row.break_start.localeCompare(a.row.break_start));
    const counting = occurrences.filter((o) => o.counts);
    const compliance: Compliance = counting.some((o) => o.severity === "red") ? "red" : counting.length ? "amber" : "green";
    const recentCount = occurrences.filter((o) => o.status !== "registration_error" && o.work_date >= since && o.work_date <= today).length;
    out.push({
      employee_id,
      full_name: list[0].full_name,
      department: list[0].department,
      compliance,
      breaks: list.length,
      occurrences,
      needingAttention: counting.length,
      recentCount,
      recurring: recentCount >= settings.recurringCount,
      days,
    });
  }
  const rank: Record<Compliance, number> = { red: 0, amber: 1, green: 2 };
  return out.sort((a, b) => rank[a.compliance] - rank[b.compliance] || Number(b.recurring) - Number(a.recurring) || a.full_name.localeCompare(b.full_name));
}

/** A YYYY-MM-DD date moved by whole days. */
export function shiftDate(day: string, by: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

/** "+27 min" / "1h 05m" style, signed when asked. */
export function minLabel(min: number): string {
  const m = Math.abs(Math.round(min));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** The lines of the "Automatic checks" list for one occurrence. */
export function automaticChecks(o: Occurrence, hm: (d: Date | string) => string): string[] {
  const lines: string[] = [];
  if (o.shift.start) lines.push(`Shift start: ${hm(o.shift.start)}`);
  if (o.shift.end) lines.push(`Shift end: ${hm(o.shift.end)}${o.shift.extendedByOvertime ? " (includes booked overtime)" : ""}`);
  if (!o.shift.fromRota && !o.shift.end) lines.push("No rota times: shift checks skipped");
  lines.push(`Break start: ${hm(o.row.break_start)}`);
  if (o.row.break_end) lines.push(`Break end: ${hm(o.row.break_end)} (${minLabel(o.row.minutes)})`);
  else lines.push(breakState(o.row) === "forgotten" ? "Break end: never recorded" : `Break running: ${minLabel(o.row.minutes)} so far`);
  switch (o.kind) {
    case "outside_shift": lines.push(`Difference: ${minLabel(o.minutesFromShift ?? 0)} after shift end`); break;
    case "before_shift": lines.push(`Difference: ${minLabel(o.minutesFromShift ?? 0)} before shift start`); break;
    case "overlaps_shift_end": lines.push(`Ran ${minLabel(o.minutesFromShift ?? 0)} past shift end`); break;
    case "near_shift_end": lines.push(`Started ${minLabel(o.minutesFromShift ?? 0)} before shift end`); break;
    default: lines.push(`Breaks this shift: ${minLabel(o.usedMin)} of ${minLabel(o.allowanceMin)} allowed`);
  }
  lines.push(`Flag: ${FLAG_LABEL[o.kind]}`);
  return lines;
}
