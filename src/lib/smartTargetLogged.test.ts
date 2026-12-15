import { describe, it, expect } from "vitest";
import { midShiftQueue, shiftKey, takeOffLogged, type LoggedOutput, type SnapshotOrder } from "./smartTargetLogged";
import { midShift, planFromQueue } from "./smartTargetAhead";
import type { QueueRow } from "./smartTargetQueue";

const q = (line: string, seq: number, sku: string, order_qty: number | null, status: string | null = "Scheduled"): QueueRow => ({
  line, seq, sku, order_qty, done_qty: 0, status,
});
const snap = (session_date: string, shift: "DAY" | "NIGHT", line: string, skus: string[]): SnapshotOrder[] =>
  skus.map((sku) => ({ session_date, shift, line, sku }));
const made = (session_date: string, shift: "DAY" | "NIGHT", line: string, sku: string, qty: number): LoggedOutput => ({
  session_date, shift, line, sku, qty,
});

const COLMAR = ["COLMAR-B1", "COLMAR-B2", "COLMAR-B3", "COLMAR-B4", "COLMAR-B5", "COLMAR-B6"];

// Line 3, 13–14/12/2026, as the database has it.
const snapshots = [
  ...snap("2026-12-13", "DAY", "Line 3", ["GREENS150-B2", "GREENS150AB-B1", "GREENS150AB-B2", ...COLMAR]),
  ...snap("2026-12-13", "NIGHT", "Line 3", ["GREENS150AB-B2", ...COLMAR]),
  ...snap("2026-12-14", "DAY", "Line 3", ["GREENS150AB-B2", ...COLMAR]),
];
const queueMonday = [q("Line 3", 1, "GREENS150AB-B2", 8333), ...COLMAR.map((s, i) => q("Line 3", i + 2, s, 3700))];
const loggedBy1200 = [
  made("2026-12-13", "DAY", "Line 3", "GREENS150AB", 5514),
  made("2026-12-13", "NIGHT", "Line 3", "GREENS150AB", 7935),
];

describe("what the line already logged comes off iTouch's orders (Line 3, 14/12)", () => {
  it("at 12:00 on Monday the Greens order has 398 left, not 8 333", () => {
    const { queue, taken } = takeOffLogged(queueMonday, snapshots, loggedBy1200, { date: "2026-12-14", shift: "DAY" });
    const greens = queue.find((r) => r.sku === "GREENS150AB-B2")!;
    expect(greens.order_qty! - greens.done_qty!).toBe(398);
    expect(taken).toEqual([expect.objectContaining({ line: 3, sku: "GREENS150AB", qty: 7935, since: "13/12 NIGHT" })]);
    expect(taken[0].notes).toMatch(/7,935 already logged on Line 3 since 13\/12 NIGHT/);
    // Marine Collagen was not made yet: nothing comes off it.
    expect(queue.filter((r) => r.sku.startsWith("COLMAR")).every((r) => r.done_qty === 0)).toBe(true);
  });

  it("counts only after the shift that closed an order: the day's 5 514 were for B1, closed that day", () => {
    const { taken } = takeOffLogged(queueMonday, snapshots, loggedBy1200, { date: "2026-12-14", shift: "DAY" });
    expect(taken[0].qty).toBe(7935);
  });

  it("at 05:30 nothing comes off, because the night logged at 05:52", () => {
    const { queue, taken } = takeOffLogged(queueMonday, snapshots, loggedBy1200.slice(0, 1), { date: "2026-12-14", shift: "DAY" });
    expect(taken).toEqual([]);
    expect(queue.find((r) => r.sku === "GREENS150AB-B2")!.done_qty).toBe(0);
  });

  it("never counts what the current shift logged", () => {
    const { taken } = takeOffLogged(queueMonday, snapshots, [made("2026-12-14", "DAY", "Line 3", "COLMAR", 1500)], { date: "2026-12-14", shift: "DAY" });
    expect(taken).toEqual([]);
  });

  it("takes off at most what the orders hold, in iTouch's order", () => {
    const queue = [q("Line 3", 1, "COLMAR-B1", 3700), q("Line 3", 2, "COLMAR-B2", 3700)];
    const s = snap("2026-12-13", "NIGHT", "Line 3", ["COLMAR-B1", "COLMAR-B2"]);
    const out = takeOffLogged(queue, s, [made("2026-12-13", "NIGHT", "Line 3", "COLMAR", 5000)], { date: "2026-12-14", shift: "DAY" });
    expect(out.queue.map((r) => r.done_qty)).toEqual([3700, 1300]);
    const over = takeOffLogged(queue, s, [made("2026-12-13", "NIGHT", "Line 3", "COLMAR", 9999)], { date: "2026-12-14", shift: "DAY" });
    expect(over.queue.map((r) => r.done_qty)).toEqual([3700, 3700]);
    expect(over.taken[0].qty).toBe(7400);
  });

  it("takes nothing off a product never seen in an earlier queue, nor another line's output", () => {
    const queue = [q("Line 3", 1, "COLMAR-B1", 3700)];
    expect(takeOffLogged(queue, [], [made("2026-12-13", "NIGHT", "Line 3", "COLMAR", 3000)], { date: "2026-12-14", shift: "DAY" }).taken).toEqual([]);
    const s = snap("2026-12-13", "NIGHT", "Line 3", ["COLMAR-B1"]);
    expect(takeOffLogged(queue, s, [made("2026-12-13", "NIGHT", "Line 4", "COLMAR", 3000)], { date: "2026-12-14", shift: "DAY" }).taken).toEqual([]);
  });

  it("orders shifts as the factory does: the night of the 13th comes after its day", () => {
    expect(shiftKey("2026-12-13", "NIGHT") > shiftKey("2026-12-13", "DAY")).toBe(true);
    expect(shiftKey("2026-12-14", "DAY") > shiftKey("2026-12-13", "NIGHT")).toBe(true);
  });
});

describe("the plan halfway through the shift", () => {
  it("puts the start-of-shift orders iTouch has closed since back first, as made in this shift", () => {
    const atStart = [q("Line 3", 1, "GREENS150AB-B2", 8333), q("Line 3", 2, "COLMAR-B1", 3700)];
    const live = [q("Line 3", 2, "COLMAR-B1", 3700, "Running"), q("Line 3", 3, "COLMAR-B2", 3700)];
    const merged = midShiftQueue(live, atStart);
    expect(merged.map((r) => [r.sku, r.status])).toEqual([
      ["GREENS150AB-B2", "Closed"], ["COLMAR-B1", "Running"], ["COLMAR-B2", "Scheduled"],
    ]);
    const plan = planFromQueue(3, merged, 0, []);
    expect(plan.jobs.map((j) => j.sku)).toEqual(["GREENS150AB", "COLMAR"]);
  });

  it("with what is logged taken off, the Monday plan is 398 of Greens and then Marine Collagen", () => {
    const merged = midShiftQueue(queueMonday, queueMonday);
    const { queue } = takeOffLogged(merged, snapshots, loggedBy1200, { date: "2026-12-14", shift: "DAY" });
    const plan = planFromQueue(3, queue, 0, []);
    expect(plan.jobs.map((j) => [j.sku, j.orderQty])).toEqual([["GREENS150AB", 398], ["COLMAR", 22200]]);
  });
});

describe("midShift: halfway through, in London", () => {
  it("in GMT the day's midpoint is 12:00Z and the night's 00:00Z", () => {
    expect(midShift(new Date("2026-12-14T12:00:00Z"))).toEqual({ date: "2026-12-14", shift: "DAY", minutesSinceMid: 0, final: false });
    expect(midShift(new Date("2026-12-14T12:20:00Z"))).toMatchObject({ shift: "DAY", final: true });
    expect(midShift(new Date("2026-12-14T12:40:00Z"))).toBeNull();
    expect(midShift(new Date("2026-12-14T11:59:00Z"))).toBeNull();
    expect(midShift(new Date("2026-12-15T00:00:00Z"))).toMatchObject({ date: "2026-12-14", shift: "NIGHT", final: false });
  });

  it("in BST they are 11:00Z and 23:00Z", () => {
    expect(midShift(new Date("2026-06-15T11:00:00Z"))).toMatchObject({ date: "2026-06-15", shift: "DAY" });
    expect(midShift(new Date("2026-06-15T23:20:00Z"))).toMatchObject({ date: "2026-06-15", shift: "NIGHT", final: true });
    expect(midShift(new Date("2026-06-15T12:00:00Z"))).toBeNull();
  });

  it("on the nights the clocks change, one cron run falls inside the window", () => {
    // 24/10/2026 night: 17:00Z to 06:00Z, 13 hours, midpoint 23:30Z.
    const autumn = ["2026-10-24T23:00:00Z", "2026-10-24T23:20:00Z", "2026-10-25T00:00:00Z", "2026-10-25T00:20:00Z"].map((t) => midShift(new Date(t)));
    expect(autumn.filter(Boolean)).toHaveLength(1);
    // 28/03/2026 night: 18:00Z to 05:00Z, 11 hours, midpoint 23:30Z.
    const spring = ["2026-03-28T23:00:00Z", "2026-03-28T23:20:00Z", "2026-03-29T00:00:00Z", "2026-03-29T00:20:00Z"].map((t) => midShift(new Date(t)));
    expect(spring.filter(Boolean)).toHaveLength(1);
  });
});
