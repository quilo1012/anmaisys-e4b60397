/**
 * Break compliance (BLOCO 190): what the monitor finds and what supervisors decide.
 *
 * The database does the finding (`break_compliance_scan`, every 5 minutes and whenever
 * the dashboard opens) and keeps every occurrence, decision and correction for good.
 * This module only reads its answers into what the screens show, so the By employee
 * tab, the review list and the employee's history always agree.
 *
 * Over the allowance uses the same rule as everything else (`breakRule`: the allowance
 * plus 5 min per break, up to 3); `break_limit_min` in SQL is the same sum.
 */
import { breakLimitMin } from "./breakRule";

export type OccurrenceKind = "over_allowance" | "near_shift_end" | "beyond_shift_end";
export type OccurrenceStatus = "open" | "approved_exception" | "registration_error" | "rejected";
/** The supervisor dashboard's filters: the four statuses, and the recurring patterns. */
export type ReviewFilter = OccurrenceStatus | "recurring";
export type Standing = "within" | "tolerance" | "over";

export const KIND_LABEL: Record<OccurrenceKind, string> = {
  over_allowance: "Over the break allowance",
  near_shift_end: "Break near the shift end",
  beyond_shift_end: "Break ran past the shift end",
};

export const STATUS_LABEL: Record<OccurrenceStatus, string> = {
  open: "Open",
  approved_exception: "Approved exception",
  registration_error: "Registration error",
  rejected: "Rejected",
};

export const FILTER_LABEL: Record<ReviewFilter, string> = { ...STATUS_LABEL, recurring: "Recurring pattern" };
export const REVIEW_FILTERS: readonly ReviewFilter[] = ["open", "approved_exception", "registration_error", "rejected", "recurring"];

export const STATUS_TONE: Record<OccurrenceStatus, string> = {
  open: "bg-amber-500 text-black hover:bg-amber-500",
  approved_exception: "bg-emerald-600 text-white hover:bg-emerald-600",
  registration_error: "bg-sky-600 text-white hover:bg-sky-600",
  rejected: "bg-destructive text-destructive-foreground hover:bg-destructive",
};

export const STANDING_LABEL: Record<Standing, string> = { within: "Within allowance", tolerance: "In tolerance", over: "Over" };

/** The shortest justification the database accepts (`break_occurrence_decide`). */
export const MIN_JUSTIFICATION = 5;

export function justificationError(text: string): string | null {
  return text.trim().length < MIN_JUSTIFICATION ? "A justification is required for every decision" : null;
}

/** One break as `break_compliance_by_employee` returns it. */
export interface ComplianceBreakRow {
  employee_id: string;
  full_name: string;
  department: string | null;
  work_date: string;
  shift_start: string;
  shift_end: string;
  effective_end: string;
  overtime: boolean;
  basis: string;
  allowance_min: number;
  limit_min: number;
  shift_used_min: number;
  shift_breaks: number;
  standing: Standing;
  start_id: string;
  start_at: string;
  end_at: string | null;
  orig_start: string;
  orig_end: string | null;
  corrected: boolean;
  forgotten: boolean;
  minutes: number;
  near_end: boolean;
  beyond_end: boolean;
  open_alerts: number;
}

export interface ComplianceShift {
  key: string;
  workDate: string;
  shiftStart: string;
  shiftEnd: string;
  effectiveEnd: string;
  overtime: boolean;
  basis: string;
  allowanceMin: number;
  limitMin: number;
  usedMin: number;
  /** Share of the allowance used, 0–∞ (1 = all of it). */
  usedShare: number;
  standing: Standing;
  breaks: ComplianceBreakRow[];
  openAlerts: number;
  /** Any break near or past the shift end. */
  shiftEndFlags: number;
}

export interface ComplianceEmployee {
  employee_id: string;
  full_name: string;
  department: string | null;
  shifts: ComplianceShift[];
  openAlerts: number;
  overShifts: number;
  shiftEndFlags: number;
  /** The worst standing over the range. */
  worst: Standing;
}

const RANK: Record<Standing, number> = { within: 0, tolerance: 1, over: 2 };

/** Breaks into people, each with their shifts (newest first) and each shift's breaks. */
export function groupByEmployee(rows: readonly ComplianceBreakRow[]): ComplianceEmployee[] {
  const people = new Map<string, ComplianceEmployee>();
  const shifts = new Map<string, ComplianceShift>();
  for (const r of rows) {
    let p = people.get(r.employee_id);
    if (!p) {
      p = { employee_id: r.employee_id, full_name: r.full_name, department: r.department, shifts: [], openAlerts: 0, overShifts: 0, shiftEndFlags: 0, worst: "within" };
      people.set(r.employee_id, p);
    }
    const key = `${r.employee_id}|${r.shift_start}`;
    let s = shifts.get(key);
    if (!s) {
      s = {
        key, workDate: r.work_date, shiftStart: r.shift_start, shiftEnd: r.shift_end, effectiveEnd: r.effective_end,
        overtime: r.overtime, basis: r.basis, allowanceMin: r.allowance_min, limitMin: r.limit_min,
        usedMin: r.shift_used_min, usedShare: r.allowance_min > 0 ? r.shift_used_min / r.allowance_min : 0,
        standing: r.standing, breaks: [], openAlerts: r.open_alerts, shiftEndFlags: 0,
      };
      shifts.set(key, s);
      p.shifts.push(s);
      p.openAlerts += r.open_alerts;
      if (r.standing === "over") p.overShifts++;
      if (RANK[r.standing] > RANK[p.worst]) p.worst = r.standing;
    }
    s.breaks.push(r);
    if (r.near_end || r.beyond_end) { s.shiftEndFlags++; p.shiftEndFlags++; }
  }
  for (const p of people.values()) {
    p.shifts.sort((a, b) => b.shiftStart.localeCompare(a.shiftStart));
    for (const s of p.shifts) s.breaks.sort((a, b) => a.start_at.localeCompare(b.start_at));
  }
  return [...people.values()].sort((a, b) =>
    b.openAlerts - a.openAlerts || RANK[b.worst] - RANK[a.worst] || a.full_name.localeCompare(b.full_name));
}

/** Where a break stands against the shift end, in words, or null when it is clear of it. */
export function shiftEndNote(r: Pick<ComplianceBreakRow, "near_end" | "beyond_end">): string | null {
  if (r.near_end) return "Started near or after the shift end";
  if (r.beyond_end) return "Ran past the shift end";
  return null;
}

/** The limit the SQL uses, from the same rule as the rest of the app. */
export const limitFor = (allowanceMin: number, breaks: number) => breakLimitMin(allowanceMin, breaks);

/** One occurrence as `break_compliance_list` returns it. */
export interface Occurrence {
  id: string;
  employee_id: string;
  full_name: string;
  department: string | null;
  kind: OccurrenceKind;
  status: OccurrenceStatus;
  work_date: string;
  shift_start: string;
  shift_end: string;
  effective_end: string;
  overtime: boolean;
  original: OccurrenceFacts;
  latest: OccurrenceFacts;
  justification: string | null;
  detected_at: string;
  decided_at: string | null;
  decided_by_name: string | null;
  corrections: number;
  recent_count: number;
  recurring: boolean;
}

/** The facts the monitor wrote (`original` once, `latest` at each scan while open). */
export interface OccurrenceFacts {
  shift_start?: string;
  shift_end?: string;
  effective_end?: string;
  overtime?: boolean;
  allowance_min?: number;
  limit_min?: number;
  used_min?: number;
  breaks?: number;
  break_start?: string;
  break_end?: string | null;
  original_break_start?: string;
  original_break_end?: string | null;
  minutes?: number;
  running?: boolean;
  corrected?: boolean;
  window_min?: number;
  minutes_over?: number | null;
  minutes_past_end?: number | null;
  still_applies?: boolean;
}

/** A short line saying what happened, from the facts. */
export function occurrenceSummary(kind: OccurrenceKind, f: OccurrenceFacts, fmt: (iso: string) => string): string {
  const at = (iso?: string | null) => (iso ? fmt(iso) : "—");
  if (kind === "over_allowance") {
    return `${f.used_min ?? 0} min of break in ${f.breaks ?? 0} break${f.breaks === 1 ? "" : "s"}; allowance ${f.allowance_min ?? 0} min, limit ${f.limit_min ?? 0} min` +
      (f.minutes_over ? ` (${f.minutes_over} min over)` : "");
  }
  if (kind === "near_shift_end") {
    return `Break started ${at(f.break_start)}; shift ends ${at(f.effective_end)} (window ${f.window_min ?? 0} min)`;
  }
  return `Break ${at(f.break_start)}–${f.break_end ? at(f.break_end) : "still running"}; shift ends ${at(f.effective_end)}` +
    (f.minutes_past_end ? ` (${f.minutes_past_end} min past)` : "");
}

/** Counts per dashboard filter. Recurring counts the open/rejected occurrences of people who are a pattern. */
export function filterCounts(list: readonly Occurrence[]): Record<ReviewFilter, number> {
  const c: Record<ReviewFilter, number> = { open: 0, approved_exception: 0, registration_error: 0, rejected: 0, recurring: 0 };
  for (const o of list) {
    c[o.status]++;
    if (o.recurring && (o.status === "open" || o.status === "rejected")) c.recurring++;
  }
  return c;
}

export function applyFilter(list: readonly Occurrence[], f: ReviewFilter): Occurrence[] {
  if (f === "recurring") return list.filter((o) => o.recurring && (o.status === "open" || o.status === "rejected"));
  return list.filter((o) => o.status === f);
}

/** One audit row as `break_compliance_history` returns it. */
export interface AuditRow {
  id: string;
  at: string;
  action: "detected" | "decision" | "correction" | "settings_changed" | "punch_removed";
  actor_name: string | null;
  occurrence_id: string | null;
  employee_id: string | null;
  full_name: string | null;
  from_status: string | null;
  to_status: string | null;
  justification: string | null;
  details: Record<string, unknown>;
}

const label = (s: string | null | undefined) => (s && s in STATUS_LABEL ? STATUS_LABEL[s as OccurrenceStatus] : s ?? "—");

/** One audit row in words. */
export function auditLine(a: AuditRow, fmt: (iso: string) => string): string {
  const d = a.details ?? {};
  const at = (v: unknown) => (typeof v === "string" ? fmt(v) : "none");
  switch (a.action) {
    case "detected": return `Detected: ${KIND_LABEL[d.kind as OccurrenceKind] ?? String(d.kind ?? "")}`;
    case "decision": return `${label(a.from_status)} → ${label(a.to_status)}`;
    case "correction": return `Corrected ${d.field === "break_end" ? "break end" : "break start"}: original ${at(d.original_value)}, corrected ${at(d.corrected_value)}`;
    case "settings_changed": return "Break settings changed";
    case "punch_removed": {
      const p = (d.punch ?? {}) as { kind?: string; punched_at?: string };
      return `Punch removed: ${p.kind ?? "punch"} at ${at(p.punched_at)}`;
    }
    default: return a.action;
  }
}

/** The settings this module adds to `punch_settings`, with the database's bounds. */
export const SETTING_BOUNDS = {
  near_shift_end_min: { min: 0, max: 120 },
  recurring_threshold: { min: 1, max: 50 },
  recurring_period_days: { min: 1, max: 365 },
} as const;

export function settingError(key: keyof typeof SETTING_BOUNDS, value: number): string | null {
  const b = SETTING_BOUNDS[key];
  if (!Number.isInteger(value) || value < b.min || value > b.max) {
    const name = { near_shift_end_min: "The Near Shift End window", recurring_threshold: "The recurring threshold", recurring_period_days: "The recurring period" }[key];
    return `${name} must be a whole number from ${b.min} to ${b.max}`;
  }
  return null;
}
