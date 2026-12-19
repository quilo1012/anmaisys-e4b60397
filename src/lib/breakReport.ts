import { isOverBreakLimit } from "./breakRule";
/**
 * The break trail by date and line (BLOCO 175).
 *
 * People move between lines, so each break is shown against the line the Headcount
 * board had them on THAT day (`breaks_report`, which reads the board and never writes
 * it). Grouped date → line → break, with each person's total for the day against their
 * shift's allowance.
 */

export interface ReportRow {
  work_date: string;
  shift: string | null;
  line: string | null;
  line_kind: string | null;
  board_status: string | null;
  employee_id: string;
  full_name: string;
  department: string | null;
  break_start: string;
  break_end: string | null;
  minutes: number;
  start_how: string;
  end_how: string | null;
  start_note: string | null;
  end_note: string | null;
  allowance_min: number;
}

/** A break nobody ended for this long is a forgotten end, not a break still running. */
export const FORGOTTEN_AFTER_MIN = 16 * 60;

export type BreakState = "ended" | "running" | "forgotten";
export function breakState(r: ReportRow): BreakState {
  if (r.break_end) return "ended";
  return r.minutes >= FORGOTTEN_AFTER_MIN ? "forgotten" : "running";
}

/** Minutes a break counts for: a forgotten one counts nothing until someone corrects it. */
export const countedMinutes = (r: ReportRow) => (breakState(r) === "forgotten" ? 0 : r.minutes);

export const NOT_ON_BOARD = "Not on the board";
export const lineOf = (r: ReportRow) => r.line ?? NOT_ON_BOARD;

export interface PersonDay { employee_id: string; totalMin: number; allowanceMin: number; breaks: number; over: boolean; forgotten: number }
export interface LineGroup { line: string; shifts: string[]; rows: ReportRow[] }
export interface DayGroup { date: string; lines: LineGroup[]; breaks: number; people: number; overPeople: number; forgotten: number; byPerson: Map<string, PersonDay> }

export function groupReport(rows: readonly ReportRow[]): DayGroup[] {
  const days = new Map<string, ReportRow[]>();
  for (const r of rows) days.set(r.work_date, [...(days.get(r.work_date) ?? []), r]);
  return [...days.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => {
      const byPerson = new Map<string, PersonDay>();
      for (const r of list) {
        const p = byPerson.get(r.employee_id) ?? { employee_id: r.employee_id, totalMin: 0, allowanceMin: r.allowance_min, breaks: 0, over: false, forgotten: 0 };
        p.totalMin += countedMinutes(r);
        p.breaks++;
        if (breakState(r) === "forgotten") p.forgotten++;
        p.over = isOverBreakLimit(p.totalMin, p.allowanceMin, p.breaks);
        byPerson.set(r.employee_id, p);
      }
      const lines = new Map<string, ReportRow[]>();
      for (const r of list) lines.set(lineOf(r), [...(lines.get(lineOf(r)) ?? []), r]);
      const lineGroups = [...lines.entries()]
        .sort((a, b) => (a[0] === NOT_ON_BOARD ? 1 : b[0] === NOT_ON_BOARD ? -1 : a[0].localeCompare(b[0], undefined, { numeric: true })))
        .map(([line, rs]) => ({
          line,
          shifts: [...new Set(rs.map((r) => r.shift).filter((s): s is string => !!s))].sort(),
          rows: [...rs].sort((a, b) => a.full_name.localeCompare(b.full_name) || a.break_start.localeCompare(b.break_start)),
        }));
      return {
        date,
        lines: lineGroups,
        breaks: list.length,
        people: byPerson.size,
        overPeople: [...byPerson.values()].filter((p) => p.over).length,
        forgotten: [...byPerson.values()].reduce((n, p) => n + p.forgotten, 0),
        byPerson,
      };
    });
}

const HOW: Record<string, string> = { fob: "FOB", qr: "QR", typed: "Typed", admin: "Admin", auto: "At clock-out" };
export const howLabel = (h: string | null | undefined) => (h ? HOW[h] ?? h : "—");

const LONDON_HM = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const hm = (iso: string | null) => (iso ? LONDON_HM.format(new Date(iso)) : "");

/** One line per break, for Excel. */
export function reportCsv(rows: readonly ReportRow[]): string {
  const head = ["Date", "Shift", "Line", "Employee", "Department", "Break start", "Break end", "Minutes", "Start via", "End via", "Note", "Allowance (min)"];
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\n;]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((r) => [
    r.work_date, r.shift ?? "", lineOf(r), r.full_name, r.department ?? "",
    hm(r.break_start), r.break_end ? hm(r.break_end) : breakState(r) === "forgotten" ? "never ended" : "running",
    countedMinutes(r), howLabel(r.start_how), howLabel(r.end_how), [r.start_note, r.end_note].filter(Boolean).join(" / "), r.allowance_min,
  ].map(esc).join(","));
  return [head.join(","), ...lines].join("\n");
}
