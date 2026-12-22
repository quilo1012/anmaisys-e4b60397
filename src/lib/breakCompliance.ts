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

// not_on_board (BLOCO 196): a break on a day the board has no working row for the person.
export type OccurrenceKind = "over_allowance" | "near_shift_end" | "beyond_shift_end" | "outside_shift" | "not_on_board";
export type OccurrenceStatus = "open" | "approved_exception" | "registration_error" | "rejected";
/** The supervisor dashboard's filters: the four statuses, and the recurring patterns. */
export type ReviewFilter = OccurrenceStatus | "recurring";
export type Standing = "within" | "tolerance" | "over";

export const KIND_LABEL: Record<OccurrenceKind, string> = {
  over_allowance: "Over the break allowance",
  near_shift_end: "Break near the shift end",
  beyond_shift_end: "Break overlaps the shift end",
  outside_shift: "Break outside the shift",
  not_on_board: "Break while not on the board",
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
  /** BLOCO 191: started at or after the shift end. */
  outside_end?: boolean;
  /** Minutes from the shift end to the break's start: negative before it, positive after. */
  after_end_min?: number;
  /** Minutes the break ran past the shift end (0 when it did not). */
  past_end_min?: number;
  window_min?: number;
  /** The occurrences recorded for this break, and for its shift's allowance. */
  break_occurrences?: OccurrenceRef[];
  shift_occurrences?: OccurrenceRef[];
}

export interface OccurrenceRef { id: string; kind: OccurrenceKind; status: OccurrenceStatus }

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
  /** Green, yellow or red over the range (BLOCO 191). */
  indicator: Indicator;
}

const RANK: Record<Standing, number> = { within: 0, tolerance: 1, over: 2 };

/** Breaks into people, each with their shifts (newest first) and each shift's breaks. */
export function groupByEmployee(rows: readonly ComplianceBreakRow[]): ComplianceEmployee[] {
  const people = new Map<string, ComplianceEmployee>();
  const shifts = new Map<string, ComplianceShift>();
  for (const r of rows) {
    let p = people.get(r.employee_id);
    if (!p) {
      p = { employee_id: r.employee_id, full_name: r.full_name, department: r.department, shifts: [], openAlerts: 0, overShifts: 0, shiftEndFlags: 0, worst: "within", indicator: "green" };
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
    if (breakFlag(r) !== "normal") { s.shiftEndFlags++; p.shiftEndFlags++; }
  }
  for (const p of people.values()) {
    p.shifts.sort((a, b) => b.shiftStart.localeCompare(a.shiftStart));
    for (const s of p.shifts) s.breaks.sort((a, b) => a.start_at.localeCompare(b.start_at));
    p.indicator = worstIndicator(p.shifts.map(shiftIndicator));
  }
  return [...people.values()].sort((a, b) =>
    IRANK[b.indicator] - IRANK[a.indicator] || b.openAlerts - a.openAlerts || RANK[b.worst] - RANK[a.worst] || a.full_name.localeCompare(b.full_name));
}

/** Where a break stands against the shift end, in words, or null when it is clear of it. */
export function shiftEndNote(r: Pick<ComplianceBreakRow, "near_end" | "beyond_end" | "outside_end" | "after_end_min">): string | null {
  const f = breakFlag(r);
  return f === "normal" ? null : flagReason(r);
}

/* ------------------------------------------------- the tracker's rules (BLOCO 191) ---- */

/** Where one break stands against the end of its shift (moved by approved overtime). */
export type BreakFlag = "normal" | "near_end" | "overlaps_end" | "outside_shift";

export function breakFlag(r: Pick<ComplianceBreakRow, "near_end" | "beyond_end" | "outside_end" | "after_end_min">): BreakFlag {
  if (r.outside_end || (r.outside_end === undefined && r.near_end && (r.after_end_min ?? -1) >= 0)) return "outside_shift";
  if (r.near_end) return "near_end";
  if (r.beyond_end) return "overlaps_end";
  return "normal";
}

export const FLAG_LABEL: Record<BreakFlag, string> = {
  normal: "Normal",
  near_end: "Near shift end",
  overlaps_end: "Overlaps shift end",
  outside_shift: "Outside shift",
};

/** The occurrence kind each flag is recorded as. */
const KIND_OF_FLAG: Record<Exclude<BreakFlag, "normal">, OccurrenceKind> = {
  near_end: "near_shift_end", overlaps_end: "beyond_shift_end", outside_shift: "outside_shift",
};

/** "+27 min after shift end", "8 min before shift end", "at the shift end". */
export function fromShiftEndLabel(afterEndMin: number | undefined | null): string {
  if (afterEndMin == null) return "—";
  if (afterEndMin === 0) return "at the shift end";
  return afterEndMin > 0 ? `+${afterEndMin} min after shift end` : `${-afterEndMin} min before shift end`;
}

/** Why a break is flagged, in words: "Outside shift +27 min". */
export function flagReason(r: Pick<ComplianceBreakRow, "near_end" | "beyond_end" | "outside_end" | "after_end_min"> & { past_end_min?: number }): string {
  switch (breakFlag(r)) {
    case "outside_shift": return `Outside shift +${Math.max(0, r.after_end_min ?? 0)} min`;
    case "near_end": return `Near shift end (${Math.abs(r.after_end_min ?? 0)} min before)`;
    case "overlaps_end": return `Overlaps shift end${r.past_end_min ? ` by ${r.past_end_min} min` : ""}`;
    default: return "Inside the shift";
  }
}

/** An occurrence a supervisor settled: it leaves red, and stays in the history. */
export const isSettled = (status: OccurrenceStatus) => status === "approved_exception" || status === "registration_error";

export type Indicator = "green" | "yellow" | "red";
const IRANK: Record<Indicator, number> = { green: 0, yellow: 1, red: 2 };
export const worstIndicator = (xs: readonly Indicator[]): Indicator =>
  xs.reduce<Indicator>((w, x) => (IRANK[x] > IRANK[w] ? x : w), "green");

/** True when every occurrence of this kind on the break/shift was settled by a supervisor. */
function settled(refs: readonly OccurrenceRef[] | undefined, kind: OccurrenceKind): boolean {
  const mine = (refs ?? []).filter((o) => o.kind === kind);
  return mine.length > 0 && mine.every((o) => isSettled(o.status));
}

/**
 * One break's colour: red outside the shift, yellow near or overlapping the end, green
 * inside. A flag a supervisor approved or recorded as a registration error is green.
 */
export function breakIndicator(r: ComplianceBreakRow): Indicator {
  const f = breakFlag(r);
  if (f === "normal" || settled(r.break_occurrences, KIND_OF_FLAG[f])) return "green";
  return f === "outside_shift" ? "red" : "yellow";
}

export type CheckResult = "pass" | "warn" | "fail" | "settled";
export interface AutomaticCheck { key: string; label: string; result: CheckResult; detail: string }

/**
 * The automatic checks for one shift, in the order a supervisor reads them. Each says
 * pass, warn (yellow), fail (red) or settled (flagged, then approved by a supervisor).
 */
export function shiftChecks(s: ComplianceShift): AutomaticCheck[] {
  const by = (flag: BreakFlag) => s.breaks.filter((b) => breakFlag(b) === flag);
  const check = (key: string, flag: Exclude<BreakFlag, "normal">, label: string, bad: "warn" | "fail"): AutomaticCheck => {
    const hits = by(flag);
    if (hits.length === 0) return { key, label, result: "pass", detail: "None" };
    const open = hits.filter((b) => !settled(b.break_occurrences, KIND_OF_FLAG[flag]));
    return {
      key, label,
      result: open.length === 0 ? "settled" : bad,
      detail: hits.map((b) => flagReason(b)).join("; "),
    };
  };
  const overSettled = settled(s.breaks[0]?.shift_occurrences, "over_allowance");
  return [
    {
      key: "allowance", label: "Within the break allowance",
      result: s.standing === "over" ? (overSettled ? "settled" : "fail") : s.standing === "tolerance" ? "warn" : "pass",
      detail: s.standing === "over"
        ? `${s.usedMin} of ${s.allowanceMin} min, past the ${s.limitMin} min limit with extra time`
        : s.standing === "tolerance"
          ? `${s.usedMin} of ${s.allowanceMin} min, inside the extra time (limit ${s.limitMin} min)`
          : `${s.usedMin} of ${s.allowanceMin} min`,
    },
    check("near", "near_end", "No break starts near the shift end", "warn"),
    check("overlap", "overlaps_end", "No break overlaps the shift end", "warn"),
    check("outside", "outside_shift", "No break outside the shift", "fail"),
    {
      key: "overtime", label: "Approved overtime considered",
      result: "pass",
      detail: s.overtime ? "Shift end moved by approved overtime" : "No approved overtime on this shift",
    },
  ];
}

/** A shift's colour: the worst of its checks, settled ones counting as green. */
export function shiftIndicator(s: ComplianceShift): Indicator {
  return worstIndicator(shiftChecks(s).map((c) => (c.result === "fail" ? "red" : c.result === "warn" ? "yellow" : "green")));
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
  /** BLOCO 197: decided by the automatic review (no decider). */
  decided_automatically?: boolean;
  /** BLOCO 197: when the supervisors were alerted about it. */
  notified_at?: string | null;
}

/** What `break_occurrence_decide_many` answers. */
export interface BulkResult { decided: number; skipped: { id: string; reason: string }[] }

/** "Approved exception: 4 decided, 1 skipped". */
export function bulkResultLine(r: BulkResult, label: string): string {
  return `${label}: ${r.decided} decided` + (r.skipped.length ? `, ${r.skipped.length} skipped` : "");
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
  minutes_after_end?: number | null;
  still_applies?: boolean;
  /** not_on_board: the board row's status that day, or "none". */
  board_status?: string | null;
}

const BOARD_STATUS_WORDS: Record<string, string> = { holiday: "on holiday", sick: "off sick", unpaid: "on unpaid leave" };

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
  if (kind === "not_on_board") {
    const st = f.board_status && f.board_status !== "none" ? BOARD_STATUS_WORDS[f.board_status] ?? f.board_status : null;
    return `Break started ${at(f.break_start)}` + (st ? `; marked ${st} on the board that day` : "; not on the board that day");
  }
  if (kind === "outside_shift") {
    const after = f.minutes_after_end ?? null;
    return `Break started ${at(f.break_start)}, after the shift ended at ${at(f.effective_end)}` + (after != null ? ` (+${Math.max(0, after)} min)` : "");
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
  action: "detected" | "decision" | "correction" | "settings_changed" | "punch_removed" | "reclassified";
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
    case "decision": return `${d.automatic ? "Automatic: " : ""}${label(a.from_status)} → ${label(a.to_status)}`;
    case "correction": return `Corrected ${d.field === "break_end" ? "break end" : "break start"}: original ${at(d.original_value)}, corrected ${at(d.corrected_value)}`;
    case "settings_changed": return "Break settings changed";
    case "reclassified": return `Reclassified: ${KIND_LABEL[d.from_kind as OccurrenceKind] ?? String(d.from_kind ?? "")} → ${KIND_LABEL[d.to_kind as OccurrenceKind] ?? String(d.to_kind ?? "")}`;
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
  auto_review_grace_min: { min: 0, max: 30 },
} as const;

export function settingError(key: keyof typeof SETTING_BOUNDS, value: number): string | null {
  const b = SETTING_BOUNDS[key];
  if (!Number.isInteger(value) || value < b.min || value > b.max) {
    const name = { near_shift_end_min: "The Near Shift End window", recurring_threshold: "The recurring threshold", recurring_period_days: "The recurring period", auto_review_grace_min: "The automatic review grace" }[key];
    return `${name} must be a whole number from ${b.min} to ${b.max}`;
  }
  return null;
}

/* ------------------------------------------------ the server's 5-minute check (BLOCO 198) ---- */

/** One row of `break_compliance_runs`. */
export interface RunRow {
  started_at: string;
  finished_at: string | null;
  found: number | null;
  auto_approved: number | null;
  alerts: number | null;
  errors: { step: string; error: string }[] | null;
}

/** Older than this, the 5-minute check has stopped: three runs missed. */
export const RUN_STALE_MIN = 15;

/**
 * Whether the server's check is healthy, in one line. Not ok when the last run is older
 * than RUN_STALE_MIN minutes, never finished, or had a step fail.
 */
export function runHealthOf(r: RunRow, now: Date): { ok: boolean; text: string } {
  const ageMin = Math.floor((now.getTime() - new Date(r.started_at).getTime()) / 60_000);
  const ago = ageMin < 1 ? "just now" : ageMin < 60 ? `${ageMin} min ago` : `${Math.floor(ageMin / 60)} h ${ageMin % 60} min ago`;
  const errors = r.errors ?? [];
  if (errors.length > 0) {
    return { ok: false, text: `The last automatic check (${ago}) had a problem in ${errors.map((e) => e.step.replace("_", " ")).join(", ")}: ${errors[0].error}` };
  }
  if (ageMin > RUN_STALE_MIN) return { ok: false, text: `The automatic check has not run for ${ago.replace(" ago", "")}. Tell the office: occurrences are not being found or announced.` };
  if (!r.finished_at) return { ok: false, text: `The automatic check started ${ago} and has not finished.` };
  const did = [
    r.found ? `${r.found} new` : null,
    r.auto_approved ? `${r.auto_approved} approved automatically` : null,
    r.alerts ? `${r.alerts} alert${r.alerts === 1 ? "" : "s"} sent` : null,
  ].filter(Boolean).join(", ");
  return { ok: true, text: `Automatic check ran ${ago}${did ? `: ${did}` : ", nothing new"}. It runs every 5 minutes.` };
}

/* ----------------------------------------------------------- who reviews breaks (BLOCO 199) ---- */

/** One login `break_reviewer_candidates` offers. */
export interface ReviewerCandidate { user_id: string; name: string; roles: string; has_push: boolean; chosen: boolean }

/** The toast after saving the list: who reviews now. */
export function reviewersChangeLine(candidates: readonly ReviewerCandidate[], picked: ReadonlySet<string>): string {
  if (picked.size === 0) return "Saved: every admin and manager reviews breaks";
  const names = candidates.filter((c) => picked.has(c.user_id)).map((c) => c.name);
  return `Saved: ${names.join(", ")} review breaks`;
}
