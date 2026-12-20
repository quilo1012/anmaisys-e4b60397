/**
 * My Overtime, in three honest figures (owner's request, 20/12/2026).
 *
 * Overtime here is never a balance of hours waiting to be taken: it is asks from a
 * supervisor and the employee's answers. So the screen shows only what the records say:
 *
 *   To answer  open asks nobody has answered yet. Offers, not hours: nothing is counted.
 *   Pending    a yes that is not a booking: on the reserve list, or waiting for the
 *              supervisor. Its hours are shown as "not approved", never as available.
 *   Approved   booked (`decision = 'accepted'`), not cancelled, still to come.
 *   Worked     booked shifts that have taken place this pay period, by the same rule as
 *              My Attendance (`summariseOvertimeShifts`: ended and no no-show/sick/
 *              cancellation recorded).
 *
 * A Headcount placement with no accepted ask behind it is the rota's overtime stamp, not a
 * yes (AGENTS.md): it is in none of these.
 */
import { askHasStarted, type OvertimeRequest, type OvertimeResponse } from "@/lib/overtimeRequests";
import { windowMinutes } from "@/lib/overtimeShifts";
import { overtimeShiftEnd } from "@/lib/myAttendance";

export type AskBucket = "needs" | "pending" | "approved" | "declined";

export interface MyAskFacts {
  request: Pick<OvertimeRequest, "id" | "status" | "on_date" | "starts_at" | "ends_at">;
  response?: Pick<OvertimeResponse, "answer" | "decision">;
  /** The person's booking was cancelled (in time or late). */
  cancelled: boolean;
  /** The ask falls on hours already theirs (board or rota). */
  clash: boolean;
}

/** Which list an ask belongs to, or null when it is in none (cancelled, closed unanswered, started). */
export function askBucket({ request: r, response: my, cancelled, clash }: MyAskFacts, now: Date): AskBucket | null {
  if (cancelled) return null;
  // A booking stays a booking when the supervisor closes the ask after picking the team.
  if (my?.decision === "accepted") return "approved";
  if (my?.answer === "no" || my?.decision === "declined") return "declined";
  if (r.status !== "open" || askHasStarted(r, now)) return null;
  if (my?.answer === "yes") return "pending";
  if (!my && !clash) return "needs";
  return null;
}

export interface OvertimeFigure { shifts: number; minutes: number }

export interface MyOvertimeSummary {
  needs: number;
  pending: OvertimeFigure;
  /** Booked and not yet ended. */
  approved: OvertimeFigure;
}

/** The counts and hours for the asks on screen. Hours are each ask's own window. */
export function summariseMyAsks(asks: readonly MyAskFacts[], now: Date): MyOvertimeSummary {
  const out: MyOvertimeSummary = { needs: 0, pending: { shifts: 0, minutes: 0 }, approved: { shifts: 0, minutes: 0 } };
  for (const a of asks) {
    const b = askBucket(a, now);
    const mins = windowMinutes(a.request.starts_at, a.request.ends_at);
    if (b === "needs") out.needs++;
    else if (b === "pending") { out.pending.shifts++; out.pending.minutes += mins; }
    else if (b === "approved" && overtimeShiftEnd(a.request, a.request.ends_at) > now) {
      out.approved.shifts++; out.approved.minutes += mins;
    }
  }
  return out;
}

/** "7h30", "8h", "45 min". */
export function hoursLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}
