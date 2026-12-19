/**
 * When a shift's breaks count as "over" (owner's decision, 19/12/2026).
 *
 * The allowance (75 min on a long shift) is usually split into three breaks, and each
 * break taken earns 5 minutes of tolerance, up to three of them. So someone who took
 * three breaks is flagged only past 75 + 15 = 90 minutes; one break, past 80.
 *
 * The allowance itself does not change: "left" is still counted against it, and the
 * tolerance only decides when a shift turns red. Every screen asks this module, so the
 * kiosk, Clock & breaks, the report and My breaks always agree.
 */
export const TOLERANCE_PER_BREAK_MIN = 5;
export const TOLERATED_BREAKS = 3;

/** Minutes of tolerance earned by the breaks taken so far this shift. */
export function toleranceMin(breaks: number): number {
  return TOLERANCE_PER_BREAK_MIN * Math.min(Math.max(0, Math.floor(breaks || 0)), TOLERATED_BREAKS);
}

/** The point past which the shift's breaks are over: the allowance plus the tolerance. */
export function breakLimitMin(allowanceMin: number, breaks: number): number {
  return allowanceMin + toleranceMin(breaks);
}

export type BreakStanding = "within" | "tolerance" | "over";

/**
 * Where a shift stands: within the allowance, past it but inside the tolerance, or over.
 */
export function breakStanding(usedMin: number, allowanceMin: number, breaks: number): BreakStanding {
  if (usedMin <= allowanceMin) return "within";
  return usedMin > breakLimitMin(allowanceMin, breaks) ? "over" : "tolerance";
}

export const isOverBreakLimit = (usedMin: number, allowanceMin: number, breaks: number) =>
  breakStanding(usedMin, allowanceMin, breaks) === "over";
