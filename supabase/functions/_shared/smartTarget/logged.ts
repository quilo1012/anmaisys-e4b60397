/**
 * What the line already logged, taken off iTouch's queue (decided 15/12/2026).
 *
 * iTouch never says how much of a works order is made: since 15/11 every queued order it
 * returned had done = 0 and status "Scheduled". An order only leaves the queue when
 * someone closes it in iTouch, and that often happens hours after the line moved on. On
 * 14/12 Line 3's queue at 05:30 still held GREENS150AB-B2 (8 333) although the night
 * before had made 7 935 of it, so the target was all Greens while the line did its deep
 * clean and started Marine Collagen.
 *
 * So the quantity left of each queued order is iTouch's order less what production_items
 * logged of that product, on that line, since the queue last moved on for that product:
 *
 *   - if an order of the product was in an earlier shift's queue and is no longer queued,
 *     it was closed in that shift; what was logged in that shift may be for it, so only
 *     the shifts after it count;
 *   - otherwise, the shifts since the product first appeared in the line's queue count;
 *   - a product never seen in an earlier queue has nothing taken off.
 *
 * Only shifts before `current` count: what the current shift logged is the current
 * shift's own output, not something taken off its plan. What is taken off goes against
 * the queued orders in iTouch's order, as previewShifts() does. Never more than an order.
 *
 * When in doubt it takes off less, not more: a shift that finished one order and began
 * the next has its whole output left with the closed order.
 */

import { parseLineNo, type LineNo, type ShiftType } from "./engine.ts";
import { queuedProduct, type QueueRow } from "./queue.ts";

/** One order in a saved start-of-shift queue (smart_target_queue_snapshots). */
export interface SnapshotOrder {
  session_date: string;
  shift: ShiftType;
  line: string;
  sku: string;
}

/** One product logged in a shift (production_items with its session), code as the product list has it. */
export interface LoggedOutput {
  session_date: string;
  shift: ShiftType;
  line: string;
  sku: string;
  qty: number;
}

/** Sortable key of a shift: the night of the 13th comes after the day of the 13th. */
export const shiftKey = (date: string, shift: ShiftType) => `${date}|${shift === "NIGHT" ? 1 : 0}`;

const orderCode = (sku: string) => String(sku ?? "").replace(/\s+/g, "").toUpperCase();

const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");
const shiftLabel = (key: string) => {
  const [date, n] = key.split("|");
  return `${date.slice(8, 10)}/${date.slice(5, 7)} ${n === "1" ? "NIGHT" : "DAY"}`;
};

export interface LoggedTakeOff {
  queue: QueueRow[];
  /** One per line and product that had something taken off, for the saved notes. */
  taken: { line: LineNo; sku: string; qty: number; since: string; notes: string }[];
}

export function takeOffLogged(
  queue: QueueRow[],
  snapshots: SnapshotOrder[],
  logged: LoggedOutput[],
  current: { date: string; shift: ShiftType },
): LoggedTakeOff {
  const now = shiftKey(current.date, current.shift);
  const out = queue.map((q) => ({ ...q }));
  const taken: LoggedTakeOff["taken"] = [];

  const lines = new Set<LineNo>();
  for (const q of out) {
    const l = parseLineNo(q.line);
    if (l !== null) lines.add(l);
  }

  for (const line of lines) {
    const own = out
      .filter((q) => parseLineNo(q.line) === line)
      .sort((a, b) => a.seq - b.seq);
    const products = [...new Set(own.map((q) => queuedProduct(q.sku)).filter((p): p is string => !!p))];

    for (const product of products) {
      const queued = new Set(own.filter((q) => queuedProduct(q.sku) === product).map((q) => orderCode(q.sku)));
      const seen = snapshots.filter(
        (s) => parseLineNo(s.line) === line && queuedProduct(s.sku) === product && shiftKey(s.session_date, s.shift) <= now,
      );
      if (!seen.length) continue;

      const closedIn = seen
        .filter((s) => !queued.has(orderCode(s.sku)))
        .map((s) => shiftKey(s.session_date, s.shift))
        .sort();
      const lastClosed = closedIn[closedIn.length - 1];
      const firstSeen = seen.map((s) => shiftKey(s.session_date, s.shift)).sort()[0];
      const counts = (key: string) => (lastClosed ? key > lastClosed : key >= firstSeen) && key < now;

      const rows = logged.filter(
        (o) => parseLineNo(o.line) === line && queuedProduct(o.sku) === product && o.qty > 0 && counts(shiftKey(o.session_date, o.shift)),
      );
      const made = rows.reduce((t, o) => t + o.qty, 0);
      if (!(made > 0)) continue;

      let left = made;
      let off = 0;
      for (const q of own) {
        if (left <= 0) break;
        if (queuedProduct(q.sku) !== product || q.order_qty === null || q.order_qty <= 0) continue;
        const room = Math.max(0, q.order_qty - Math.max(0, q.done_qty ?? 0));
        const take = Math.min(room, left);
        if (take <= 0) continue;
        q.done_qty = Math.max(0, q.done_qty ?? 0) + take;
        left -= take;
        off += take;
      }
      if (off <= 0) continue;

      const since = shiftLabel(rows.map((o) => shiftKey(o.session_date, o.shift)).sort()[0]);
      taken.push({
        line,
        sku: product,
        qty: off,
        since,
        notes: `${product}: ${fmt(made)} already logged on Line ${line} since ${since}; ${fmt(off)} taken off iTouch's order, because iTouch does not report what is made.`,
      });
    }
  }
  return { queue: out, taken };
}

/**
 * The plan of the shift as it stands at its midpoint: the orders iTouch still queues, and
 * before them the start-of-shift orders it has since closed — those were made, or closed,
 * in this shift, so they belong to its plan. Closed orders keep their start-of-shift order
 * and come first, as "Closed".
 */
export function midShiftQueue(live: QueueRow[], atStart: QueueRow[]): QueueRow[] {
  const liveCodes = new Set(live.map((q) => `${parseLineNo(q.line)}|${orderCode(q.sku)}`));
  const closed = atStart
    .filter((q) => !liveCodes.has(`${parseLineNo(q.line)}|${orderCode(q.sku)}`))
    .map((q) => ({ ...q, status: "Closed", seq: q.seq - 10_000 }));
  return [...closed, ...live.map((q) => ({ ...q }))];
}
