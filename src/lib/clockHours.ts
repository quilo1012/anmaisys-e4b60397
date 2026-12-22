/**
 * Hours from the kiosk's clock in / clock out (owner, 21/12/2026).
 *
 * Clock in / clock out at the kiosk is the TimeMoto backup (`punch_settings.clock_punches_enabled`).
 * This turns those punches into shifts: when someone came in, went home, how long their
 * breaks took, and the hours in between. It is shown and exported only: the board
 * reconciliation and the month close keep reading the TimeMoto import.
 *
 * Pure functions, so every rule here is tested without a database.
 */
import type { Punch } from "@/lib/punches";

/** A clock in that was never closed after this long is a missed clock out, not a shift still going. */
export const OPEN_SHIFT_LIMIT_HOURS = 16;
/** Past the end of their shift by this much, somebody still clocked in has probably forgotten. */
export const CLOCK_OUT_GRACE_MIN = 30;
/** Shift length when the person has no rota. */
export const DEFAULT_SHIFT_HOURS = 12;

export type ShiftStatus = "done" | "at_work" | "no_clock_out";

export interface ClockShift {
  employee_id: string;
  /** London date of the clock in: the day the shift belongs to, night shifts included. */
  day: string;
  clock_in: string;
  /** null while at work, or when the clock out was never passed. */
  clock_out: string | null;
  breaks: number;
  break_min: number;
  /** Clock in to clock out (or to now while at work), less the breaks. 0 when there is no clock out. */
  worked_min: number;
  status: ShiftStatus;
  /** Whether the clock out was entered by an admin rather than passed at the kiosk. */
  corrected_out: boolean;
}

const LONDON_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
export const londonDay = (iso: string | Date) => LONDON_DAY.format(typeof iso === "string" ? new Date(iso) : iso);

const mins = (a: string, b: string | Date) => Math.max(0, Math.round(((typeof b === "string" ? new Date(b) : b).getTime() - new Date(a).getTime()) / 60000));

/**
 * Every shift in these punches. A shift starts at a clock in and ends at the next clock
 * out. Breaks inside it are added up; a break still open when the shift ends is counted
 * to the clock out (the database closes it the same way). Punches outside a shift
 * (breaks on a day nobody clocked in) are not hours and are left out.
 *
 * A second clock in before any clock out closes the first shift as "no clock out".
 * So does a shift open longer than `OPEN_SHIFT_LIMIT_HOURS`.
 */
export function clockShifts(punches: readonly Punch[], now: Date): ClockShift[] {
  const byPerson = new Map<string, Punch[]>();
  for (const p of punches) byPerson.set(p.employee_id, [...(byPerson.get(p.employee_id) ?? []), p]);
  const out: ClockShift[] = [];
  for (const [employee_id, list] of byPerson) {
    const sorted = [...list].sort((a, b) => a.punched_at.localeCompare(b.punched_at) || a.id.localeCompare(b.id));
    let cur: { in: string; breaks: number; breakMin: number; breakFrom: string | null } | null = null;
    const close = (end: string | null, status: ShiftStatus, corrected: boolean) => {
      if (!cur) return;
      let breakMin = cur.breakMin;
      if (cur.breakFrom) breakMin += mins(cur.breakFrom, end ?? now);
      const span = end ? mins(cur.in, end) : status === "at_work" ? mins(cur.in, now) : 0;
      out.push({
        employee_id, day: londonDay(cur.in), clock_in: cur.in, clock_out: end,
        breaks: cur.breaks, break_min: breakMin,
        worked_min: status === "no_clock_out" ? 0 : Math.max(0, span - breakMin),
        status, corrected_out: corrected,
      });
      cur = null;
    };
    for (const p of sorted) {
      if (p.kind === "clock_in") {
        if (cur) close(null, "no_clock_out", false);
        cur = { in: p.punched_at, breaks: 0, breakMin: 0, breakFrom: null };
      } else if (!cur) {
        continue;
      } else if (p.kind === "break_start") {
        if (!cur.breakFrom) { cur.breakFrom = p.punched_at; cur.breaks += 1; }
      } else if (p.kind === "break_end") {
        if (cur.breakFrom) { cur.breakMin += mins(cur.breakFrom, p.punched_at); cur.breakFrom = null; }
      } else if (p.kind === "clock_out") {
        close(p.punched_at, "done", p.source === "admin");
      }
    }
    if (cur) {
      const open = cur as { in: string };
      close(null, mins(open.in, now) > OPEN_SHIFT_LIMIT_HOURS * 60 ? "no_clock_out" : "at_work", false);
    }
  }
  return out.sort((a, b) => a.clock_in.localeCompare(b.clock_in));
}

/**
 * Still clocked in well past the end of their shift: their rota's length (or 12 hours)
 * after the clock in, plus `CLOCK_OUT_GRACE_MIN`. Shifts already past the open limit
 * count too: nobody clocked them out.
 */
export function forgottenClockOuts(shifts: readonly ClockShift[], now: Date, shiftHoursOf: (employeeId: string) => number | null): ClockShift[] {
  return shifts.filter((s) => {
    if (s.status === "no_clock_out" && !s.clock_out) return true;
    if (s.status !== "at_work") return false;
    const hours = shiftHoursOf(s.employee_id) ?? DEFAULT_SHIFT_HOURS;
    return mins(s.clock_in, now) > hours * 60 + CLOCK_OUT_GRACE_MIN;
  });
}

/** Board statuses that mean "expected at work today". Sick and holiday are not. */
export const ON_THE_FLOOR = new Set(["assigned", "overtime", "training"]);

/**
 * The board against the clock for one day: who the board expects but never clocked in,
 * and who clocked in without being on the board.
 */
export function boardVsClock(board: readonly { employee_id: string; status: string }[], shifts: readonly ClockShift[]) {
  const expected = new Set(board.filter((b) => ON_THE_FLOOR.has(b.status)).map((b) => b.employee_id));
  const onBoardAtAll = new Set(board.map((b) => b.employee_id));
  const clocked = new Set(shifts.map((s) => s.employee_id));
  return {
    notClockedIn: [...expected].filter((id) => !clocked.has(id)),
    notOnBoard: [...clocked].filter((id) => !onBoardAtAll.has(id)),
  };
}

/** "8h05" for the hours columns; "—" when there is nothing to count. */
export function hoursLabel(min: number | null): string {
  if (min === null) return "—";
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}
