import { describe, it, expect } from "vitest";
import { batchFillStandards, batchRunMinutes, buildStopIndex, type BatchRun, type StopWindow } from "./batchFillStandards";
import { machineKey } from "./approvedFillTimes";

const b = (start: string, end: string, quantity: number, o: any = {}) => ({ line: "Line 2", sku: "CW2CL", name: null, batch: null, date: "2026-11-26", startedAt: `2026-11-26T${start}:00Z`, finishedAt: `2026-11-26T${end}:00Z`, quantity, ...o });

describe("fill standard from production batches", () => {
  it("removes recorded stops inside the batch, counting overlaps once", () => {
    const stops = [{ line: "Filler Line 2", startedAt: "2026-11-26T08:10:00Z", endedAt: "2026-11-26T08:20:00Z" }, { line: "Line 2", startedAt: "2026-11-26T08:15:00Z", endedAt: "2026-11-26T08:30:00Z" }];
    expect(batchRunMinutes(b("08:00", "09:00", 100), buildStopIndex(stops))).toBe(40);
  });
  it("uses the median seconds per unit and needs three batches", () => {
    const two = batchFillStandards([b("08:00", "09:00", 360), b("10:00", "11:00", 400)], []);
    expect(two[0].ready).toBe(false);
    const [s] = batchFillStandards([b("08:00", "09:00", 360), b("10:00", "11:00", 400), b("12:00", "13:00", 300)], []);
    expect(s.standardSeconds).toBe(10);
    expect(s.ready).toBe(true);
  });
  it("drops an outlier batch and ignores batches without a finish", () => {
    const [s] = batchFillStandards([b("08:00", "09:00", 360), b("09:00", "10:00", 360), b("10:00", "11:00", 400), b("11:00", "12:00", 300), b("12:00", "13:00", 40), b("13:00", "13:00", 100)], []);
    expect(s.samples).toHaveLength(5);
    expect(s.samples.filter((x) => x.outlier)).toHaveLength(1);
    expect(s.standardSeconds).toBe(10);
  });
  it("blocks stops with missing timestamps rather than assuming zero downtime", () => {
    expect(batchFillStandards([b("08:00", "09:00", 360)], [{ line: "Line 2", date: "2026-11-26", startedAt: null, endedAt: null, durationMinutes: 10 }])).toEqual([]);
  });
  it("does not reuse overlapping product windows as individual run time", () => {
    expect(batchFillStandards([b("08:00", "09:00", 360), b("08:30", "09:30", 300, { sku: "OTHER" })], [])).toEqual([]);
  });
  it("keeps capsules seconds per unit below a filler cycle floor", () => {
    expect(batchFillStandards([b("08:00", "09:00", 120000)], [])[0].standardSeconds).toBe(0.03);
  });
  it("retains a stop starting before the searched window, including nested intervals", () => {
    const index = buildStopIndex([
      { line: "Line 2", startedAt: "2026-11-26T07:00:00Z", endedAt: "2026-11-26T08:45:00Z" },
      { line: "Line 2", startedAt: "2026-11-26T07:30:00Z", endedAt: "2026-11-26T07:45:00Z" },
      { line: "Line 2", startedAt: "2026-11-26T08:40:00Z", endedAt: "2026-11-26T08:50:00Z" },
      { line: "Line 2", startedAt: "2026-11-26T09:00:00Z", endedAt: "2026-11-26T10:00:00Z" },
    ]);
    expect(batchRunMinutes(b("08:00", "09:00", 100), index)).toBe(10);
  });
  it("only blocks unusable positive stops on the batch line and applicable date", () => {
    const bad = { line: "Line 2", date: "2026-11-25", startedAt: null, endedAt: null, durationMinutes: 10 };
    expect(batchRunMinutes(b("08:00", "09:00", 100), buildStopIndex([bad]))).toBe(60);
    expect(batchRunMinutes(b("08:00", "09:00", 100), buildStopIndex([{ ...bad, date: undefined }]))).toBeNull();
    expect(batchRunMinutes(b("08:00", "09:00", 100), buildStopIndex([{ ...bad, line: "Line 3", date: undefined }]))).toBe(60);
  });
  it("matches the original scan for deterministic overlapping, clipped and malformed stops", () => {
    let seed = 12345;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
    const epoch = Date.parse("2026-11-26T00:00:00Z");
    const stamp = (minutes: number) => new Date(epoch + minutes * 60000).toISOString();
    const stops: StopWindow[] = Array.from({ length: 600 }, (_, i) => {
      const start = Math.floor(random() * 1440);
      return { line: i % 3 === 0 ? "Filler Line 2" : `Line ${3 + i % 5}`, date: i % 17 === 0 ? "2026-11-25" : undefined,
        startedAt: stamp(start), endedAt: i % 17 === 0 ? null : stamp(start + Math.floor(random() * 100)), durationMinutes: 10 };
    });
    const index = buildStopIndex(stops);
    for (let i = 0; i < 100; i++) {
      const a = Math.floor(random() * 1300), z = a + 60;
      const batch = b("08:00", "09:00", 100, { startedAt: stamp(a), finishedAt: stamp(z), line: `Line ${2 + i % 6}` });
      expect(batchRunMinutes(batch, index)).toBe(originalRunMinutes(batch, stops));
    }
  });
});

/** Frozen pre-optimization reference: used only to guard exact calculation equivalence. */
function originalRunMinutes(b: BatchRun, stops: StopWindow[]) {
  const a = Date.parse(b.startedAt), z = Date.parse(b.finishedAt), key = machineKey(b.line);
  if (!Number.isFinite(a) || !Number.isFinite(z) || z <= a) return null;
  if (stops.some((s) => machineKey(s.line) === key && (!s.date || s.date === b.date) && (s.durationMinutes ?? 0) > 0
    && (!s.startedAt || !s.endedAt || !Number.isFinite(Date.parse(s.startedAt)) || !Number.isFinite(Date.parse(s.endedAt)) || Date.parse(s.endedAt) <= Date.parse(s.startedAt)))) return null;
  const parts = stops.filter((s) => machineKey(s.line) === key)
    .map((s) => [Math.max(a, Date.parse(s.startedAt ?? "")), Math.min(z, Date.parse(s.endedAt ?? ""))])
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s).sort((x, y) => x[0] - y[0]);
  let stopped = 0, end = -Infinity;
  for (const [s, e] of parts) { const from = Math.max(s, end); if (e > from) stopped += e - from; end = Math.max(end, e); }
  return (z - a - stopped) / 60000;
}
