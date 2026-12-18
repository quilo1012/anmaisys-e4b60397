/**
 * My breaks (BLOCO 175): what `my_break_status()` answers, read for the employee's card.
 *
 * The database counts the minutes when it answers; the card ticks between answers, so a
 * break in progress keeps adding up without asking the server every second. Only a
 * break in progress moves: a finished one is a fixed number.
 */
import type { PunchState } from "@/lib/punches";

export interface MyBreakStatus {
  employee_id: string;
  state: PunchState;
  since: string | null;
  allowance_min: number;
  used_min: number;
  breaks: number;
  shift_start: string | null;
  has_rota: boolean;
}

export interface MyBreakView {
  onBreak: boolean;
  /** Minutes on the break in progress (0 when not on one). */
  breakNowMin: number;
  usedMin: number;
  allowanceMin: number;
  /** What is left; negative when the shift has taken more than its allowance. */
  leftMin: number;
  over: boolean;
  breaks: number;
  since: string | null;
}

export function myBreakView(s: MyBreakStatus, answeredAt: Date, now: Date): MyBreakView {
  const onBreak = s.state === "break";
  const ticked = onBreak ? Math.max(0, Math.floor((now.getTime() - answeredAt.getTime()) / 60000)) : 0;
  const usedMin = Math.max(0, s.used_min) + ticked;
  const breakNowMin = onBreak && s.since ? Math.max(0, Math.floor((now.getTime() - new Date(s.since).getTime()) / 60000)) : 0;
  const leftMin = s.allowance_min - usedMin;
  return {
    onBreak,
    breakNowMin,
    usedMin,
    allowanceMin: s.allowance_min,
    leftMin,
    over: leftMin < 0,
    breaks: s.breaks,
    since: s.since,
  };
}
