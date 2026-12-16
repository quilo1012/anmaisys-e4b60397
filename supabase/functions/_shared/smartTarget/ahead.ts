/**
 * The shift's target, made 1 h 15 after the shift starts (decided 16/12/2026; it was
 * 30 minutes before the start from 05/11, Q32–Q40). At 05:30 iTouch's queue was often
 * not yet what the shift would run: the office corrects it in the first hour. So the
 * target is made at 07:15 and 19:15 London, with a last try at 07:35 and 19:35, for the
 * whole shift from its start. Until then the tablet says when the target comes.
 *
 * What follows is the original design; "before the shift" now reads "at 07:15".
 *
 * The operator should find the target on the line tablet when the shift begins. The
 * plan Smart Target reads during a shift (production_items) only exists once the shift
 * is opened, so before the shift the plan comes from iTouch's queue instead: each
 * line's queued works orders, in iTouch's order, with what is left to make of each.
 *
 * The server run (smart-target-ahead) calls this twice before each shift, about 30 and
 * 10 minutes ahead (Q37). The first run saves the lines that have jobs. The last run also
 * saves "no jobs in iTouch" for each line that still has none, so a late import is
 * measured instead of guessed (Q36). The database keeps the first save per line, so the
 * second run never changes what the first one saved.
 *
 * The job filling when the queue is read is still filling until the shift starts. Its
 * quantity is reduced by the minutes left × the line's rate for it (Q38), and the job
 * says so. A job that would finish before the shift starts is dropped, and its SKU is
 * still what the line was last filling.
 */

import {
  ENGINE_VERSION,
  forecastShift,
  normaliseSku,
  parseLineNo,
  shiftWindow,
  type LineNo,
  type PlannedJob,
  type RateRecord,
  type ShiftForecast,
  type ShiftType,
  type CleaningRule,
  type CleaningStep,
} from "./engine.ts";
import { queuedProduct, type QueueRow } from "./queue.ts";
import { isEstimateRate, isSampleProduct, LINE_RATES_CONFIG, planRates, type CleanCycle, type HistoryShift, type LineFactor } from "./rates.ts";

/** The shift's target is made this long after the shift starts: 07:15 and 19:15 (16/12). */
export const TARGET_AFTER_START_MINUTES = 75;
/** From this long after the start a run is the last one: lines still without jobs are saved as such (07:35, 19:35). */
export const TARGET_FINAL_MINUTES = 95;
/** A run this long after the start or later does nothing (07:55, 19:55). The office page may freeze from here. */
export const TARGET_LAST_TRY_MINUTES = 115;

/** Saved for a line whose iTouch queue was empty on the last run before the shift. */
export const NO_ITOUCH_JOBS = "no_itouch_jobs";

const LINES: LineNo[] = [1, 2, 3, 4, 5, 6];
const MS_PER_MIN = 60_000;

export interface AheadShift {
  date: string;
  shift: ShiftType;
  /** Minutes since the shift started. */
  minutesSinceStart: number;
  final: boolean;
}

const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The shift that started 75–115 minutes ago (07:15–07:55, 19:15–19:55 London), or null. */
export function aheadShift(now: Date): AheadShift | null {
  const t = now.getTime();
  for (const date of [ymd(t - 86_400_000), ymd(t)]) {
    for (const shift of ["DAY", "NIGHT"] as ShiftType[]) {
      const w = shiftWindow(date, shift);
      if (!w) continue;
      const since = (t - w.startMs) / MS_PER_MIN;
      if (since >= TARGET_AFTER_START_MINUTES && since < TARGET_LAST_TRY_MINUTES) {
        return { date, shift, minutesSinceStart: Math.round(since * 10) / 10, final: since >= TARGET_FINAL_MINUTES };
      }
    }
  }
  return null;
}

/**
 * Whether the office page may freeze its own target for this shift: only once the
 * server's runs for the shift are over, so the page never takes the place of the target
 * made at 07:15 from the corrected queue.
 */
export function pageMayFreeze(date: string, shift: ShiftType, now: Date = new Date()): boolean {
  const w = shiftWindow(date, shift);
  if (!w) return false;
  return (now.getTime() - w.startMs) / MS_PER_MIN >= TARGET_LAST_TRY_MINUTES;
}

// ── Halfway through the shift (decided 30/11, BLOCO 170) ─────────────────────

/** A run this long after the shift's midpoint or later does nothing. */
export const MIDSHIFT_LAST_TRY_MINUTES = 40;
/** From this long after the midpoint, a run is the last one. */
export const MIDSHIFT_FINAL_MINUTES = 20;

export interface MidShift {
  date: string;
  shift: ShiftType;
  /** Minutes since the shift's midpoint. */
  minutesSinceMid: number;
  final: boolean;
}

/**
 * The shift whose midpoint passed less than 40 minutes ago, or null. The midpoint is
 * halfway between the shift's start and end in London, so 12:00 and 00:00, and on the
 * night the clocks change it is halfway through the longer or shorter night.
 */
export function midShift(now: Date): MidShift | null {
  const t = now.getTime();
  for (const date of [ymd(t - 86_400_000), ymd(t)]) {
    for (const shift of ["DAY", "NIGHT"] as ShiftType[]) {
      const w = shiftWindow(date, shift);
      if (!w) continue;
      const since = (t - (w.startMs + w.endMs) / 2) / MS_PER_MIN;
      if (since >= 0 && since < MIDSHIFT_LAST_TRY_MINUTES) {
        return { date, shift, minutesSinceMid: Math.round(since * 10) / 10, final: since >= MIDSHIFT_FINAL_MINUTES };
      }
    }
  }
  return null;
}

const ratePerMinute = (rates: RateRecord[], sku: string | null): number | null => {
  if (!sku) return null;
  const r = rates.find((x) => normaliseSku(x.sku) === sku);
  if (!r || !(r.value > 0)) return null;
  return r.unit === "containers/minute" ? r.value : r.unit === "containers/hour" ? r.value / 60 : null;
};

export interface QueuePlan {
  jobs: PlannedJob[];
  /** The SKU filling when the queue was read, or undefined when no job was running. */
  previousSku: string | undefined;
  notes: string[];
}

/**
 * One line's jobs from the queue: running job first, then iTouch's order. Each job's
 * order quantity is what was left (order − made). Consecutive rows of the same SKU are
 * one run, as in buildShiftInputs().
 */
export function planFromQueue(line: LineNo, queue: QueueRow[], minutesToStart: number, rates: RateRecord[]): QueuePlan {
  const rows = queue
    .filter((q) => parseLineNo(q.line) === line)
    .sort((a, b) => {
      // Orders closed since the start of the shift were made in it, so they come first (midShiftQueue).
      const rank = (q: QueueRow) => (q.status === "Closed" ? 0 : q.status === "Running" ? 1 : 2);
      return rank(a) !== rank(b) ? rank(a) - rank(b) : a.seq - b.seq;
    });
  const notes: string[] = [];
  const left = (q: QueueRow) =>
    q.order_qty === null || q.order_qty <= 0 ? null : q.order_qty - Math.max(0, q.done_qty ?? 0);

  let previousSku: string | undefined;
  const plan: { sku: string | null; qty: number | null; id: string }[] = [];
  rows.forEach((q, i) => {
    const sku = queuedProduct(q.sku);
    let qty = left(q);
    if (i === 0 && q.status === "Running") {
      previousSku = sku ?? undefined;
      const perMin = ratePerMinute(rates, sku);
      if (qty !== null && perMin !== null) {
        const still = Math.round(perMin * minutesToStart);
        qty -= still;
        notes.push(
          qty > 0
            ? `${q.sku} was filling when iTouch was read: about ${still} more are expected before the shift starts, so ${qty} are left for this shift (estimated left at the start).`
            : `${q.sku} was filling when iTouch was read and should finish before the shift starts.`,
        );
      } else if (qty !== null) {
        notes.push(`${q.sku} was filling when iTouch was read; with no rate for it, what it makes before the shift starts is not taken off.`);
      }
    }
    // An order already made gives this shift nothing to make.
    if (qty !== null && qty <= 0) return;
    plan.push({ sku, qty, id: `${line}-${q.seq}-${sku ?? "unknown"}` });
  });

  const jobs: PlannedJob[] = [];
  for (const p of plan) {
    const last = jobs[jobs.length - 1];
    if (last && p.sku !== null && last.sku === p.sku) {
      last.orderQty = last.orderQty !== null && last.orderQty !== undefined && p.qty !== null ? last.orderQty + p.qty : null;
      last.batches = (last.batches ?? 1) + 1;
      continue;
    }
    jobs.push({ jobId: p.id, sku: p.sku, sequence: jobs.length + 1, orderQty: p.qty, batches: 1 });
  }
  return { jobs, previousSku, notes };
}

/** One row for save: the same fields the page saves, plus where it came from. */
export interface AheadRow {
  line: LineNo;
  shown: boolean;
  expected_total: number | null;
  expected_per_hour: number | null;
  status: string;
  confidence: string;
  factor: number | null;
  factor_shifts: number | null;
  jobs: { sku: string | null | undefined; order: number | null | undefined; expected: number | null; basis: string | null; estimated: boolean; cleaning?: { kind: string; minutes: number } | null }[];
  engine_version: string;
  notes: string[];
}

export interface AheadInput {
  date: string;
  shift: ShiftType;
  /** Minutes before the shift starts for the running job to keep filling; 0 forecasts the whole shift from its start. */
  minutesToStart: number;
  final: boolean;
  queue: QueueRow[];
  /** Cleaned iTouch cycles; empty means no rates at all. */
  cycles: CleanCycle[];
  factors: LineFactor[];
  /** The eight weeks the factor read, for the rates observed on each line (Q43a). */
  history: HistoryShift[];
  /** A SKU's product family, so the line's own shifts can overrule a rate far from them. */
  familyOf?: (sku: string) => string | null;
  /** Whether a SKU is a sample; by its code alone if not given. */
  isSample?: (sku: string) => boolean;
  /** The last product logged on the shift before, per line, for a queue with nothing running. */
  previousSkus?: Partial<Record<LineNo, string | undefined>>;
  /** Lines whose number reaches the tablet. */
  shownLines: readonly LineNo[];
  /** Each line's deep and drill clean rule (Q81); none charged without it. */
  cleaningFor?: (line: LineNo) => CleaningRule | null;
}

/**
 * Every line's forecast from the queue. Lines with no queued jobs are left out, except
 * on the last run, where they are saved as NO_ITOUCH_JOBS. Lines not shown are forecast
 * too, with `shown` false, as the page does (Q27).
 */
export function forecastAhead(input: AheadInput): { rows: AheadRow[]; forecasts: Map<LineNo, ShiftForecast> } {
  const rows: AheadRow[] = [];
  const forecasts = new Map<LineNo, ShiftForecast>();
  for (const line of LINES) {
    const factor = input.factors.find((f) => f.line === line) ?? null;
    const inputs = {
      cycles: input.cycles,
      factor,
      history: input.history,
      familyOf: input.familyOf ?? (() => null),
      isSample: input.isSample ?? ((sku: string) => isSampleProduct(sku)),
    };
    // The running job's quantity needs its rate, and the rates need the plan's products.
    const first = planRates(line, planFromQueue(line, input.queue, 0, []).jobs, inputs);
    const plan = planFromQueue(line, input.queue, input.minutesToStart, first.rates);
    const { jobs: plannedJobs, rates } = planRates(line, plan.jobs, inputs);
    const shown = input.shownLines.includes(line);
    if (!plan.jobs.length) {
      if (input.final) {
        rows.push({
          line, shown, expected_total: null, expected_per_hour: null, status: NO_ITOUCH_JOBS, confidence: "none",
          factor: factor?.factor ?? null, factor_shifts: factor?.shiftsUsed ?? null,
          jobs: [], engine_version: ENGINE_VERSION,
          notes: [`No jobs in iTouch's queue for Line ${line} when it was read for the shift's target.`],
        });
      }
      continue;
    }
    const result = forecastShift({
      date: input.date,
      shift: input.shift,
      line,
      jobs: plannedJobs,
      previousSku: plan.previousSku ?? input.previousSkus?.[line],
      breaks: null,
      downtime: [],
      rates,
      cleaning: input.cleaningFor?.(line) ?? null,
      events: [],
      eventSemantics: null,
    }, LINE_RATES_CONFIG);
    forecasts.set(line, result);
    rows.push({
      line,
      shown,
      expected_total: result.expectedTotal,
      expected_per_hour: result.expectedPerHour,
      status: result.status,
      confidence: result.confidence,
      factor: factor?.factor ?? null,
      factor_shifts: factor?.shiftsUsed ?? null,
      jobs: result.jobs.map((j) => ({
        sku: j.sku, order: j.orderQty, expected: j.expectedContainers, basis: j.allocation?.basis ?? null, estimated: isEstimateRate(j.rate?.source),
        cleaning: j.cleaning ? { kind: j.cleaning.kind, minutes: j.cleaning.minutes } : null,
      })),
      engine_version: ENGINE_VERSION,
      notes: plan.notes,
    });
  }
  return { rows, forecasts };
}

/** Logged products the frozen plan did not have, in the order they were logged. */
export function productsOffPlan(
  target: { jobs: { sku?: string | null | undefined }[] },
  loggedCodes: string[],
  familyOf: (sku: string) => string | null = () => null,
): string[] {
  // Same family is the same product: PERUCRE500 running where CRE500 was queued is on plan.
  const keyOf = (sku: string | null | undefined) => {
    const code = normaliseSku(sku);
    return code ? familyOf(code) ?? code : null;
  };
  const planned = new Set(target.jobs.map((j) => keyOf(j.sku)).filter(Boolean));
  const out: string[] = [];
  for (const code of loggedCodes) {
    const key = keyOf(code);
    if (key && !planned.has(key) && !out.includes(code)) out.push(code);
  }
  return out;
}

// ── The next shifts, ahead of time (decided 10/11, Q84) ───────────────────────

export interface PreviewLine {
  line: LineNo;
  expectedTotal: number | null;
  jobs: { sku: string | null; expected: number | null; cleaning: CleaningStep | null }[];
}

export interface PreviewShift {
  date: string;
  shift: ShiftType;
  lines: PreviewLine[];
}

export type PreviewInput = Omit<AheadInput, "date" | "shift" | "minutesToStart" | "final" | "shownLines"> & {
  nowMs: number;
  /** How many shifts after the current one. */
  count?: number;
};

const nextShiftOf = (date: string, shift: ShiftType): { date: string; shift: ShiftType } => {
  if (shift === "DAY") return { date, shift: "NIGHT" };
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return { date: d.toISOString().slice(0, 10), shift: "DAY" };
};

/** The shift the moment falls in. */
export function shiftAt(nowMs: number): { date: string; shift: ShiftType } | null {
  for (const date of [ymd(nowMs - 86_400_000), ymd(nowMs)]) {
    for (const shift of ["DAY", "NIGHT"] as ShiftType[]) {
      const w = shiftWindow(date, shift);
      if (w && nowMs >= w.startMs && nowMs < w.endMs) return { date, shift };
    }
  }
  return null;
}

/** Takes what each job is expected to make off the queue, in the queue's order. */
function consume(queue: QueueRow[], line: LineNo, made: { sku: string | null; expected: number | null }[]): QueueRow[] {
  const out = queue.map((q) => ({ ...q }));
  const own = out
    .filter((q) => parseLineNo(q.line) === line)
    .sort((a, b) => (a.status === "Running" ? 0 : 1) - (b.status === "Running" ? 0 : 1) || a.seq - b.seq);
  for (const m of made) {
    let left = Math.max(0, m.expected ?? 0);
    for (const q of own) {
      if (left <= 0) break;
      if (!m.sku || queuedProduct(q.sku) !== m.sku || q.order_qty === null) continue;
      const room = Math.max(0, q.order_qty - Math.max(0, q.done_qty ?? 0));
      const take = Math.min(room, left);
      q.done_qty = Math.max(0, q.done_qty ?? 0) + take;
      left -= take;
    }
  }
  return out;
}

/**
 * What the next shifts should make, from iTouch's queue as it stands now. The rest of the
 * current shift is forecast first, with the time already gone blocked, and taken off the
 * queue; each next shift then starts from what is left, with the last product made before
 * it as the one on the line, so its first clean is charged. A preview: nothing is saved,
 * and the kept number is still made 30 minutes before each shift.
 */
export function previewShifts(input: PreviewInput): PreviewShift[] {
  const now = shiftAt(input.nowMs);
  if (!now) return [];
  let queue = input.queue;
  const lastSku = new Map<LineNo, string | undefined>(LINES.map((l) => [l, input.previousSkus?.[l]]));
  const out: PreviewShift[] = [];
  let cur = now;
  for (let step = 0; step <= (input.count ?? 2); step++) {
    const w = shiftWindow(cur.date, cur.shift)!;
    const lines: PreviewLine[] = [];
    for (const line of LINES) {
      const inputs = {
        cycles: input.cycles,
        factor: input.factors.find((f) => f.line === line) ?? null,
        history: input.history,
        familyOf: input.familyOf ?? (() => null),
        isSample: input.isSample ?? ((sku: string) => isSampleProduct(sku)),
      };
      const plan = planFromQueue(line, queue, 0, []);
      if (step === 0 && plan.previousSku) lastSku.set(line, plan.previousSku);
      if (!plan.jobs.length) {
        if (step > 0) lines.push({ line, expectedTotal: null, jobs: [] });
        continue;
      }
      const { jobs, rates } = planRates(line, plan.jobs, inputs);
      const result = forecastShift({
        date: cur.date,
        shift: cur.shift,
        line,
        jobs,
        previousSku: step === 0 ? plan.previousSku ?? lastSku.get(line) : lastSku.get(line),
        breaks: null,
        // The current shift from now on only: what has gone is gone.
        downtime: step === 0 ? [{ start: new Date(w.startMs).toISOString(), end: new Date(input.nowMs).toISOString(), reason: "already passed" }] : [],
        rates,
        cleaning: input.cleaningFor?.(line) ?? null,
        events: [],
        eventSemantics: null,
      }, LINE_RATES_CONFIG);
      const made = result.jobs.map((j) => ({ sku: j.sku, expected: j.expectedContainers }));
      queue = consume(queue, line, made);
      const last = [...result.jobs].reverse().find((j) => (j.expectedContainers ?? 0) > 0);
      if (last?.sku) lastSku.set(line, last.sku);
      if (step > 0) {
        lines.push({
          line,
          expectedTotal: result.expectedTotal,
          jobs: result.jobs.filter((j) => (j.expectedContainers ?? 0) > 0).map((j) => ({ sku: j.sku, expected: j.expectedContainers, cleaning: j.cleaning })),
        });
      }
    }
    if (step > 0) out.push({ date: cur.date, shift: cur.shift, lines });
    cur = nextShiftOf(cur.date, cur.shift);
  }
  return out;
}

