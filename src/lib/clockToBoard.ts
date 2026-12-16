/**
 * The board follows the clock on early finishes.
 *
 * Owner's decision, 16/12/2026, replacing the "neither corrects the other" rule of
 * 02/10 for this one case: when TimeMoto shows somebody clocked out well before the end
 * of the shift the board booked them on, the board gets the same "went home at" time,
 * so the Headcount, its hours and the close read the day as it happened.
 *
 * Narrow on purpose:
 * - only a plain day on the rota (`assigned`) with no early finish recorded yet — a time
 *   a supervisor typed is never overwritten, and an overtime ask has its own window;
 * - only when the clock-out is more than `TOLERANCE_MIN` before the booked end, so a
 *   normal 17:55 clock-out does not mark the whole floor as leaving early;
 * - only with both clock times, the clock-out after the clock-in inside the shift.
 */

/**
 * Who the board is corrected for: the Weekend crew in Production, Lab and Office
 * (owner's decision, 16/12/2026). Everybody else's board stays exactly as typed.
 */
export const SYNC_CREW = "Weekend";
export const SYNC_DEPARTMENTS = ["Production", "Lab", "Office"];

/** Whether an employee's board follows the clock. */
export function followsClock(e: { shift_group?: string | null; department?: string | null }): boolean {
  const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
  return norm(e.shift_group) === SYNC_CREW.toLowerCase()
    && SYNC_DEPARTMENTS.some((d) => d.toLowerCase() === norm(e.department));
}

/** Minutes before the booked end that still count as a full day. */
export const TOLERANCE_MIN = 15;

/** The board's two shifts: Day 06:00–18:00, Night 18:00–06:00. */
const SHIFT_START: Record<string, number> = { Day: 6 * 60, Night: 18 * 60 };
const SHIFT_MIN = 12 * 60;

function toMin(t: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec((t ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]); const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export interface ClockDay { employee_id: string; on_date: string; start_time: string | null; end_time: string | null }
export interface BoardDay {
  id: string; employee_id: string; on_date: string; shift: string; status: string;
  left_early_at: string | null; overtime_request_id?: string | null; half_day?: boolean | null;
}

export interface EarlyFinish { allocationId: string; employeeId: string; onDate: string; leftAt: string }

/** "6:00" / "06:00:00" → "06:00". */
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** The board rows that should now carry the clock's early finish. */
export function earlyFinishesFromClock(clock: ReadonlyArray<ClockDay>, board: ReadonlyArray<BoardDay>): EarlyFinish[] {
  const byKey = new Map(clock.map((c) => [`${c.employee_id} ${c.on_date}`, c]));
  const out: EarlyFinish[] = [];
  for (const b of board) {
    if (b.status !== "assigned" || b.left_early_at || b.overtime_request_id || b.half_day) continue;
    const start = SHIFT_START[b.shift];
    if (start == null) continue;
    const c = byKey.get(`${b.employee_id} ${b.on_date}`);
    const inAt = toMin(c?.start_time); const outAt = toMin(c?.end_time);
    if (inAt == null || outAt == null) continue;
    // Minutes into the shift, so a night shift's 02:00 reads as eight hours in.
    const rel = (t: number) => (t - start + 1440) % 1440;
    const relIn = rel(inAt) > SHIFT_MIN + 120 ? 0 : rel(inAt); // clocked in before the start
    const relOut = rel(outAt);
    if (relOut <= relIn || relOut > SHIFT_MIN) continue;
    if (SHIFT_MIN - relOut <= TOLERANCE_MIN) continue;
    out.push({ allocationId: b.id, employeeId: b.employee_id, onDate: b.on_date, leftAt: hhmm(outAt) });
  }
  return out;
}
