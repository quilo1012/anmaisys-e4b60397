/**
 * The Production board (BLOCO 203): one row per active Production employee, as
 * `production_attendance_today()` returns it. What the kiosk recorded, the person's code,
 * the word Holiday for approved holiday leave, and what the office has to act on.
 * Read only: nothing here writes a punch, the Headcount board or TimeMoto.
 */

export type ProductionState = "in" | "break" | "off" | "holiday";
export type ProductionMissing = "no_code" | "no_clock_in" | "no_clock_out";

export interface ProductionRow {
  employee_id: string;
  full_name: string;
  department: string | null;
  code: string | null;
  code_kind: "fob" | "timemoto" | null;
  state: ProductionState;
  since: string | null;
  clock_in_at: string | null;
  clock_out_at: string | null;
  breaks: { start: string; end: string | null }[] | null;
  break_min: number | null;
  worked_min: number | null;
  on_holiday: boolean;
  due_today: boolean;
  shift_start: string | null;
  shift_end: string | null;
  missing: ProductionMissing | null;
  reminder_at: string | null;
}

/** The colours the office asked for: green working, orange break, red off, blue holiday, yellow action. */
export type Tone = "green" | "orange" | "red" | "blue" | "yellow";

export const STATE_LABEL: Record<ProductionState, string> = {
  in: "Working",
  break: "On break",
  off: "Not working",
  holiday: "Holiday",
};

export const STATE_TONE: Record<ProductionState, Tone> = {
  in: "green",
  break: "orange",
  off: "red",
  holiday: "blue",
};

export const MISSING_LABEL: Record<ProductionMissing, string> = {
  no_code: "No FOB or TimeMoto ID: cannot use the kiosk",
  no_clock_in: "On the board, shift started, no clock in",
  no_clock_out: "Clocked in over 13 hours ago, no clock out",
};

export function isMissing(value: unknown): value is ProductionMissing {
  return value === "no_code" || value === "no_clock_in" || value === "no_clock_out";
}

/** Rows straight from the server, with anything unexpected made safe for the screen. */
export function normaliseRows(data: unknown): ProductionRow[] {
  if (!Array.isArray(data)) return [];
  return data.map((r: Record<string, unknown>) => {
    const state = r.state === "in" || r.state === "break" || r.state === "holiday" ? r.state : "off";
    return {
      employee_id: String(r.employee_id),
      full_name: String(r.full_name ?? "Unknown"),
      department: (r.department as string | null) ?? null,
      code: (r.code as string | null) ?? null,
      code_kind: r.code_kind === "fob" || r.code_kind === "timemoto" ? r.code_kind : null,
      state,
      since: (r.since as string | null) ?? null,
      clock_in_at: (r.clock_in_at as string | null) ?? null,
      clock_out_at: (r.clock_out_at as string | null) ?? null,
      breaks: Array.isArray(r.breaks) ? (r.breaks as { start: string; end: string | null }[]) : [],
      break_min: typeof r.break_min === "number" ? r.break_min : null,
      worked_min: typeof r.worked_min === "number" ? r.worked_min : null,
      on_holiday: r.on_holiday === true,
      due_today: r.due_today === true,
      shift_start: (r.shift_start as string | null) ?? null,
      shift_end: (r.shift_end as string | null) ?? null,
      missing: isMissing(r.missing) ? r.missing : null,
      reminder_at: (r.reminder_at as string | null) ?? null,
    };
  });
}

export type ProductionFilter = "all" | ProductionState | "action";

export function matchesFilter(row: ProductionRow, filter: ProductionFilter): boolean {
  if (filter === "all") return true;
  if (filter === "action") return row.missing !== null;
  return row.state === filter;
}

export function matchesSearch(row: ProductionRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return row.full_name.toLowerCase().includes(q) || (row.code ?? "").toLowerCase().includes(q);
}

export function countBy(rows: readonly ProductionRow[]): Record<ProductionFilter, number> {
  const out: Record<ProductionFilter, number> = { all: rows.length, in: 0, break: 0, off: 0, holiday: 0, action: 0 };
  for (const r of rows) {
    out[r.state] += 1;
    if (r.missing) out.action += 1;
  }
  return out;
}

/** Action needed first, then on a break, working, holiday, not working; by name inside each. */
const ORDER: Record<ProductionState, number> = { break: 1, in: 2, holiday: 3, off: 4 };
export function sortRows(rows: readonly ProductionRow[]): ProductionRow[] {
  return [...rows].sort((a, b) =>
    Number(!!b.missing) - Number(!!a.missing)
    || ORDER[a.state] - ORDER[b.state]
    || a.full_name.localeCompare(b.full_name));
}

/** "7h 05m", "45m", or "—" when there is nothing to count. */
export function hoursLabel(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return "—";
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return h > 0 ? `${h}h ${String(rest).padStart(2, "0")}m` : `${rest}m`;
}

export function codeLabel(row: Pick<ProductionRow, "code" | "code_kind">): string {
  if (!row.code) return "No code";
  return row.code_kind === "fob" ? `FOB ${row.code}` : `ID ${row.code}`;
}
