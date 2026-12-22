import { eachDate, leaveDays, MAX_LEAVE_CALENDAR_DAYS, type LeaveDays } from "./leaveDays";

/** The notice under which the phone warns. Not a rule: the approver decides. */
export const SHORT_NOTICE_DAYS = 14;

export interface LeaveRequestCheck {
  /** Why it cannot be sent, or null. */
  problem: string | null;
  /** Something worth knowing before sending, or null. */
  warning: string | null;
  days: LeaveDays | null;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/**
 * What the employee's leave form says about the dates they picked: the same checks the
 * server makes (`request_my_leave`), said before sending, plus the short-notice warning
 * and the holiday they would have left. Working days come from their own pattern, as
 * on the Annual Leave screen (`leaveDays`).
 */
export function checkLeaveRequest(
  start: string, end: string, today: string, patternDays: number[] | null | undefined,
  kind: "holiday" | "unpaid", remaining: number | null,
): LeaveRequestCheck {
  if (!start || !end) return { problem: "Choose the first and last day.", warning: null, days: null };
  if (end < start) return { problem: "The last day is before the first: check the dates.", warning: null, days: null };
  if (start < today) return { problem: "Leave starts today or later.", warning: null, days: null };
  if (eachDate(start, end).length > MAX_LEAVE_CALENDAR_DAYS) {
    return { problem: "That is more than a year: check the year on both dates.", warning: null, days: null };
  }
  const days = leaveDays(start, end, patternDays);
  if (days.workingDays === 0) return { problem: "You are not rostered on any of these days.", warning: null, days };
  const notice = daysBetween(today, start);
  const warnings: string[] = [];
  if (notice < SHORT_NOTICE_DAYS) warnings.push(`Less than ${SHORT_NOTICE_DAYS} days' notice: it may not be approved.`);
  if (kind === "holiday" && remaining != null && days.workingDays != null && days.workingDays > remaining) {
    warnings.push(`That is ${days.workingDays} working days and you have ${remaining} left.`);
  }
  return { problem: null, warning: warnings.join(" ") || null, days };
}
