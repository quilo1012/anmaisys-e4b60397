import { describe, it, expect } from "vitest";
import {
  aheadShift,
  pageMayFreeze,
  forecastAhead,
  planFromQueue,
  NO_ITOUCH_JOBS,
  productsOffPlan,
} from "./smartTargetAhead";
import { fillFromQueue, queuedProduct, type QueueRow } from "./smartTargetQueue";
import type { CleanCycle, LineFactor } from "./smartTargetRates";
import type { RateRecord } from "./smartTargetEngine";

/** 5 November 2026 is GMT: London wall time equals UTC. */
const q = (line: string, seq: number, sku: string, order: number | null, done: number | null, status: string | null = null): QueueRow => ({
  line, seq, sku, order_qty: order, done_qty: done, status,
});
const rate = (sku: string, perHour: number): RateRecord => ({
  line: 2, sku, value: perHour, unit: "containers/hour", status: "provisional", sampleShifts: 20, source: "fixture",
});

describe("aheadShift: the shift's target at 07:15 and 19:15 (16/12)", () => {
  it("acts 75–115 minutes after the start, and the 07:35 run is the last", () => {
    expect(aheadShift(new Date("2026-12-16T07:15:00Z"))).toEqual({ date: "2026-12-16", shift: "DAY", minutesSinceStart: 75, final: false });
    expect(aheadShift(new Date("2026-12-16T07:35:00Z"))).toEqual({ date: "2026-12-16", shift: "DAY", minutesSinceStart: 95, final: true });
    expect(aheadShift(new Date("2026-12-16T19:15:00Z"))).toMatchObject({ date: "2026-12-16", shift: "NIGHT", final: false });
    expect(aheadShift(new Date("2026-12-16T19:35:00Z"))).toMatchObject({ date: "2026-12-16", shift: "NIGHT", final: true });
  });

  it("does nothing at the old hours, nor outside the window, so one cron serves GMT and BST", () => {
    expect(aheadShift(new Date("2026-12-16T05:30:00Z"))).toBeNull();
    expect(aheadShift(new Date("2026-12-16T17:30:00Z"))).toBeNull();
    expect(aheadShift(new Date("2026-12-16T06:15:00Z"))).toBeNull();
    expect(aheadShift(new Date("2026-12-16T07:55:00Z"))).toBeNull();
    // In BST the day shift starts at 05:00 UTC: 06:15 UTC is 07:15 London.
    expect(aheadShift(new Date("2026-07-01T06:15:00Z"))).toMatchObject({ date: "2026-07-01", shift: "DAY", minutesSinceStart: 75 });
    expect(aheadShift(new Date("2026-07-01T18:35:00Z"))).toMatchObject({ date: "2026-07-01", shift: "NIGHT", final: true });
    expect(aheadShift(new Date("2026-07-01T07:15:00Z"))).toBeNull();
  });

  it("lets the office page freeze its own target only after the server's last try", () => {
    expect(pageMayFreeze("2026-12-16", "DAY", new Date("2026-12-16T06:30:00Z"))).toBe(false);
    expect(pageMayFreeze("2026-12-16", "DAY", new Date("2026-12-16T07:40:00Z"))).toBe(false);
    expect(pageMayFreeze("2026-12-16", "DAY", new Date("2026-12-16T07:55:00Z"))).toBe(true);
    expect(pageMayFreeze("2026-12-16", "NIGHT", new Date("2026-12-16T19:00:00Z"))).toBe(false);
    expect(pageMayFreeze("2026-12-16", "NIGHT", new Date("2026-12-16T20:00:00Z"))).toBe(true);
  });
});

describe("planFromQueue", () => {
  it("puts the running job first and takes off what it fills before the shift starts (Q38)", () => {
    const plan = planFromQueue(2, [
      q("Line 2", 1, "next", 3000, 0),
      q("Line 2", 4, "run", 5000, 3000, "Running"),
      q("Line 4", 1, "other", 900, 0),
    ], 30, [rate("RUN", 600)]);
    // 2000 left, minus 30 min at 600/h = 300.
    expect(plan.jobs.map((j) => [j.sku, j.orderQty])).toEqual([["RUN", 1700], ["NEXT", 3000]]);
    expect(plan.previousSku).toBe("RUN");
    expect(plan.notes[0]).toMatch(/estimated left at the start/);
  });

  it("drops a running job that finishes before the shift, but the line was still last filling it", () => {
    const plan = planFromQueue(2, [q("Line 2", 1, "run", 1000, 900, "Running"), q("Line 2", 2, "next", 500, 0)], 30, [rate("RUN", 600)]);
    expect(plan.jobs.map((j) => j.sku)).toEqual(["NEXT"]);
    expect(plan.previousSku).toBe("RUN");
  });

  it("takes nothing off without a rate, and says so", () => {
    const plan = planFromQueue(2, [q("Line 2", 1, "run", 1000, 200, "Running")], 30, []);
    expect(plan.jobs[0].orderQty).toBe(800);
    expect(plan.notes[0]).toMatch(/not taken off/);
  });

  it("leaves the starting SKU unknown when nothing is running, and skips orders already made", () => {
    const plan = planFromQueue(2, [q("Line 2", 1, "a", 1000, 1000), q("Line 2", 2, "b", null, null)], 30, []);
    expect(plan.previousSku).toBeUndefined();
    expect(plan.jobs.map((j) => [j.sku, j.orderQty])).toEqual([["B", null]]);
  });
});

describe("batches in iTouch's queue", () => {
  it("are one job of one product, as on 06/11: CRE500 - B15 to B20 on Line 4", () => {
    const plan = planFromQueue(4, [
      q("Line 4", 15, "CRE500 - B15", 2500, 0, "Scheduled"),
      q("Line 4", 16, "CRE500 - B16", 2500, 0, "Scheduled"),
      q("Line 5", 1, "BEEFXPCA -B1", 1777, 0, "Scheduled"),
    ], 0, []);
    expect(plan.jobs.map((j) => [j.sku, j.orderQty])).toEqual([["CRE500", 5000]]);
    expect(planFromQueue(5, [q("Line 5", 1, "BEEFXPCA -B1", 1777, 0)], 0, []).jobs[0].sku).toBe("BEEFXPCA");
  });

  it("fill a plan row with the whole run, not its first batch", () => {
    const { jobs, filled } = fillFromQueue(4, [{ jobId: "a", sku: "CRE500", sequence: 1, orderQty: null }], [
      q("Line 4", 15, "CRE500 - B15", 2500, 500),
      q("Line 4", 16, "CRE500 - B16", 2500, 0),
    ]);
    expect(filled).toBe(1);
    expect(jobs[0].orderQty).toBe(4500);
  });

  it("leave a part code that only looks like a batch alone", () => {
    expect(queuedProduct("PERUCRE1KG - 26")).toBe("PERUCRE1KG - 26");
    expect(queuedProduct("BCAA")).toBe("BCAA");
  });
});

describe("forecastAhead", () => {
  const cycles: CleanCycle[] = [{ line: 2, sku: "A", idealPerHour: 1200, cycleSeconds: 3, source: "iTouch" }];
  const factors: LineFactor[] = [{ line: 2, factor: 0.5, shiftsUsed: 30, excluded: [] }];
  const base = { date: "2026-11-05", shift: "DAY" as const, minutesToStart: 30, cycles, factors, history: [], shownLines: [2, 4, 5] as const };

  it("forecasts the lines with jobs and leaves out empty ones before the last run", () => {
    const { rows } = forecastAhead({ ...base, final: false, queue: [q("Line 2", 1, "A", 100000, 0)] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ line: 2, shown: true, status: expect.not.stringMatching(NO_ITOUCH_JOBS), factor: 0.5, factor_shifts: 30 });
    // 600/h for the rest of the shift: the order is bigger than the shift.
    expect(rows[0].expected_total).toBeGreaterThan(5000);
    expect(rows[0].expected_per_hour).toBeGreaterThan(0);
    expect(rows[0].jobs[0]).toMatchObject({ sku: "A", order: 100000, basis: "order_qty_at_rate" });
  });

  it("on the last run, saves every line without jobs as such, never with a number (Q36)", () => {
    const { rows } = forecastAhead({ ...base, final: true, minutesToStart: 10, queue: [q("Line 2", 1, "A", 1000, 0)] });
    const empty = rows.filter((r) => r.status === NO_ITOUCH_JOBS);
    expect(empty.map((r) => r.line)).toEqual([1, 3, 4, 5, 6]);
    expect(empty.every((r) => r.expected_total === null && r.jobs.length === 0)).toBe(true);
    expect(empty.find((r) => r.line === 1)?.shown).toBe(false);
  });

  it("shows the lines the visibility rule says, and forecasts the rest in shadow (Q45a)", () => {
    const { rows } = forecastAhead({ ...base, shownLines: [1], final: false, queue: [q("Line 1", 1, "A", 1000, 0), q("Line 2", 1, "A", 1000, 0)] });
    expect(rows.map((r) => [r.line, r.shown])).toEqual([[1, true], [2, false]]);
  });

  it("times Line 2's samples by the batch, so they take the shift, as on 06/11 (Q63a)", () => {
    const made = (n: number) => ({ key: `2026-10-0${n}|DAY|2`, line: 2 as const, made: [{ sku: "AUISOCLEARCF", qty: 5000 }], netMinutes: 645, setupMinutes: 30 });
    const { rows } = forecastAhead({ ...base, cycles: [], factors: [], shownLines: [2], final: false, history: [made(1), made(2)], queue: [
      q("Line 2", 1, "BLENDEDCOLDEBLOATLGT - B2", 80, 0, "Scheduled"),
      q("Line 2", 2, "BLENDEDCOLIMMUNBOG", 33, 0, "Scheduled"),
      q("Line 2", 3, "BLENDEDCOLIMMUNBR", 50, 0, "Scheduled"),
      q("Line 2", 4, "AUISOCLEARCF - B1", 1888, 0, "Scheduled"),
    ] });
    expect(rows[0].jobs.slice(0, 3).map((j) => j.expected)).toEqual([80, 33, 50]);
    // 3 × 185 min leaves about 90 min of 645, less a change, at about 488/h: far from 3,000.
    expect(rows[0].expected_total).toBeGreaterThan(163);
    expect(rows[0].expected_total).toBeLessThan(1000);
    expect(rows[0].jobs.every((j) => !j.estimated)).toBe(true);
  });

  it("marks a forecast resting on an estimate", () => {
    const { rows } = forecastAhead({ ...base, shownLines: [2], final: false, queue: [q("Line 2", 1, "A", 100000, 0)] });
    expect(rows[0].jobs[0].estimated).toBe(true);
  });

  it("takes the last product logged when nothing in the queue is running, so the same product pays no change", () => {
    const queue = [q("Line 5", 1, "BEEFXPOM - B4", 888, 0, "Scheduled")];
    const cycles5: CleanCycle[] = [{ line: 5, sku: "BEEFXPOM", idealPerHour: 553.8, cycleSeconds: 6.5, source: "iTouch" }];
    const factors5: LineFactor[] = [{ line: 5, factor: 0.5, shiftsUsed: 30, excluded: [] }];
    const { forecasts } = forecastAhead({ ...base, cycles: cycles5, factors: factors5, shownLines: [5], final: false, queue, previousSkus: { 5: "BEEFXPOM" } });
    expect(forecasts.get(5)?.jobs[0]).toMatchObject({ transition: "same_sku", changeoverMinutes: 0, mixingMinutes: 0 });
  });

  it("forecasts held-back lines in shadow", () => {
    const { rows } = forecastAhead({ ...base, final: false, queue: [q("Line 1", 1, "A", 1000, 0)] });
    expect(rows).toEqual([expect.objectContaining({ line: 1, shown: false })]);
  });
});

describe("productsOffPlan", () => {
  it("lists logged products the frozen plan did not have, once each, whatever their spelling", () => {
    const target = { jobs: [{ sku: "AFCIB" }, { sku: "ISO850" }] };
    expect(productsOffPlan(target, ["afcib ", "CARBBM", "ISO850", "CARBBM"])).toEqual(["CARBBM"]);
    expect(productsOffPlan(target, ["AFCIB"])).toEqual([]);
  });
});

describe("what counts as off the plan (Q65a)", () => {
  const familyOf = (sku: string) => (sku.endsWith("CRE500") ? "CREATINE 500G" : sku === "CW4V" ? "CRITICAL WHEY 450G" : null);

  it("does not flag a market variant of the same product, as Line 4 on 06/11", () => {
    expect(productsOffPlan({ jobs: [{ sku: "CRE500" }] }, ["PERUCRE500"], familyOf)).toEqual([]);
  });

  it("flags another product, as Lines 5 and 6 on 06/11", () => {
    expect(productsOffPlan({ jobs: [{ sku: "BEEFXPOM" }, { sku: "BEEFXPCA" }] }, ["BEEFXPOM", "BEEFXP900CA"], familyOf)).toEqual(["BEEFXP900CA"]);
    expect(productsOffPlan({ jobs: [{ sku: "CWBAG450V" }] }, ["CW4V", "CW825V"], familyOf)).toEqual(["CW4V", "CW825V"]);
  });
});

