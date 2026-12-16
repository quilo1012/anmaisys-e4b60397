/**
 * The adjusted target at the end of the shift (decided 16/12/2026, BLOCO 173).
 *
 * The target made at 07:15/19:15 stays the one measured. Once the shift is over,
 * smart_target_shift_review() works out what the line should have made with what really
 * happened: the products it made, the planned stops it really had and the time it lost
 * to maintenance, which is shown apart as a loss. Within ±3% of it the shift is on its
 * adjusted target; further away, the review says why, from what the system knows:
 * waiting beyond the line's usual, speed while running against its usual, and the crew.
 */

/** One line's row from smart_target_shift_review(). */
export interface ShiftReviewRow {
  line: number;
  target: number | null;
  actual: number | null;
  adjusted: number | null;
  maintenance_loss: number | null;
  gross_minutes: number | null;
  planned_minutes: number | null;
  maintenance_minutes: number | null;
  waiting_minutes: number | null;
  waiting_usual: number | null;
  waiting_loss: number | null;
  running_minutes: number | null;
  speed_vs_usual: number | null;
  crew: number | null;
  crew_usual: number | null;
  pace_shifts: number | null;
  untimed: string[] | null;
}

/** Within this much of the adjusted target, the shift is on it (owner, 16/12). */
export const ON_ADJUSTED_PCT = 3;
/** Fewer earlier shifts than this and the line's usual pace is not known well enough. */
export const MIN_PACE_SHIFTS = 5;
/** Speed while running, against the line's usual, worth naming. */
const SPEED_WORTH_NAMING_PCT = 5;

export interface ShiftReviewSummary {
  adjusted: number | null;
  /** Made against the adjusted target, in percent; null without one. */
  vsAdjusted: number | null;
  onAdjusted: boolean;
  /** Units lost to maintenance, as a negative number; 0 when none. */
  maintenance: number;
  lines: string[];
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");

export function reviewSummary(r: ShiftReviewRow | null | undefined): ShiftReviewSummary | null {
  if (!r) return null;
  const lines: string[] = [];
  const maintenance = r.maintenance_loss && r.maintenance_loss > 0 ? -r.maintenance_loss : 0;

  if (r.untimed?.length) {
    lines.push(`No adjusted target: no iTouch cycle time for ${r.untimed.join(", ")}.`);
  } else if ((r.pace_shifts ?? 0) < MIN_PACE_SHIFTS) {
    lines.push(`No adjusted target yet: only ${r.pace_shifts ?? 0} earlier shifts with every product timed, ${MIN_PACE_SHIFTS} are needed.`);
  }
  const adjusted = r.adjusted !== null && r.adjusted > 0 && !r.untimed?.length && (r.pace_shifts ?? 0) >= MIN_PACE_SHIFTS ? r.adjusted : null;

  if ((r.maintenance_minutes ?? 0) > 0) {
    lines.push(
      maintenance < 0
        ? `Maintenance: ${r.maintenance_minutes} min stopped, about ${fmt(-maintenance)} lost. Not counted against the line.`
        : `Maintenance: ${r.maintenance_minutes} min stopped. Not counted against the line.`,
    );
  }

  const actual = r.actual ?? 0;
  const vsAdjusted = adjusted !== null && actual > 0 ? Math.round(((actual - adjusted) / adjusted) * 1000) / 10 : null;
  const onAdjusted = vsAdjusted !== null && Math.abs(vsAdjusted) <= ON_ADJUSTED_PCT;

  if (vsAdjusted !== null) {
    const gap = fmt(Math.abs(actual - adjusted!));
    lines.push(
      onAdjusted
        ? `Made ${fmt(actual)}, within ${ON_ADJUSTED_PCT}% of the adjusted target.`
        : actual < adjusted!
          ? `Made ${gap} under the adjusted target (${vsAdjusted}%).`
          : `Made ${gap} over the adjusted target (+${vsAdjusted}%).`,
    );
  }

  // The reasons, only when the shift is off its adjusted target.
  if (vsAdjusted !== null && !onAdjusted) {
    const waiting = r.waiting_minutes ?? 0;
    const usual = r.waiting_usual ?? 0;
    if (waiting > usual) {
      lines.push(
        `Waiting (quality, warehouse, alarms): ${waiting} min, usual ${usual}` +
          (r.waiting_loss && r.waiting_loss > 0 ? `, about ${fmt(r.waiting_loss)} lost.` : "."),
      );
    } else if (actual < adjusted! && waiting > 0) {
      lines.push(`Waiting (quality, warehouse, alarms): ${waiting} min, no more than usual.`);
    }
    if (r.speed_vs_usual !== null && Math.abs(r.speed_vs_usual) >= SPEED_WORTH_NAMING_PCT) {
      const pct = Math.abs(Math.round(r.speed_vs_usual));
      lines.push(`While running, ${pct}% ${r.speed_vs_usual < 0 ? "slower" : "faster"} than usual for these products (${r.running_minutes ?? 0} min running).`);
    }
    if (r.crew !== null && r.crew_usual !== null && r.crew !== r.crew_usual) {
      lines.push(`Crew: ${r.crew} on the Headcount, usual ${r.crew_usual}.`);
    } else if (r.crew === null && r.crew_usual !== null) {
      lines.push(`Crew: nobody on the Headcount for this line, usual ${r.crew_usual}.`);
    }
  }
  return { adjusted, vsAdjusted, onAdjusted, maintenance, lines };
}
