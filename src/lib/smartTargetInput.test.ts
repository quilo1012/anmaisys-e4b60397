import { describe, it, expect } from "vitest";
import { buildShiftInputs, lineGaps, setupMinutes, MISSING_INPUTS, type SmartTargetItem, type SmartTargetSession } from "./smartTargetInput";
import { buildSkuCatalogue } from "./lineSku";
import { forecastShift } from "./smartTargetEngine";

const catalogue = buildSkuCatalogue([
  { id: "sku-a", code: "ABEENG", name: "A.B.E ENERGY", target_per_hour: 720 },
  { id: "sku-b", code: "COL165SR", name: "COLLAGEN STRAWBERRY", target_per_hour: 0 },
]);

const session = (id: string, line: string, over: Partial<SmartTargetSession> = {}): SmartTargetSession => ({
  id, line, session_date: "2026-11-03", shift: "DAY", ...over,
});
const item = (id: string, session_id: string, display_order: number, over: Partial<SmartTargetItem> = {}): SmartTargetItem => ({
  id, session_id, display_order, sku_id: null, sku_code_text: null, planned_qty: 100, ...over,
});

describe("buildShiftInputs", () => {
  it("gives one input per Line 1–6, with that line's jobs in display order", () => {
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [session("s1", "Line 1")], [
      item("i2", "s1", 2, { sku_code_text: "COL165SR" }),
      item("i1", "s1", 1, { sku_id: "sku-a" }),
    ], catalogue);
    expect(lines.map((l) => l.line)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(lines[0].input.jobs.map((j) => [j.jobId, j.sku, j.sequence])).toEqual([["i1", "ABEENG", 1], ["i2", "COL165SR", 2]]);
    expect(lines[1].input.jobs).toEqual([]);
  });

  it("keeps only the chosen date and shift, and reads the shift case-blind", () => {
    const { lines } = buildShiftInputs("2026-11-03", "NIGHT", [
      session("d", "Line 2"),
      session("n", "Line 2", { shift: "night" }),
      session("x", "Line 2", { shift: "NIGHT", session_date: "2026-11-02" }),
    ], [item("i-d", "d", 1), item("i-n", "n", 1), item("i-x", "x", 1)], catalogue);
    expect(lines[1].sessionIds).toEqual(["n"]);
    expect(lines[1].input.jobs.map((j) => j.jobId)).toEqual(["i-n"]);
  });

  it("names lines outside 1–6 instead of dropping them silently", () => {
    const { otherLines } = buildShiftInputs("2026-11-03", "DAY", [session("t", "Tablet Line"), session("g", "GEL Line")], [], catalogue);
    expect(otherLines).toEqual(["GEL Line", "Tablet Line"]);
  });

  it("notes two sessions for the same line and reads both", () => {
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [session("a", "Line 3"), session("b", "line 3")], [item("ia", "a", 1), item("ib", "b", 1)], catalogue);
    expect(lines[2].notes[0]).toMatch(/2 production sessions/);
    expect(lines[2].input.jobs).toHaveLength(2);
  });

  it("runs two sessions' jobs one session after the other, never interleaved", () => {
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [
      session("late", "Line 3", { started_at: "2026-11-03T12:00:00Z" }),
      session("early", "Line 3", { started_at: "2026-11-03T06:05:00Z" }),
    ], [item("C", "late", 1), item("D", "late", 2), item("A", "early", 1), item("B", "early", 2)], catalogue);
    expect(lines[2].input.jobs.map((j) => j.jobId)).toEqual(["A", "B", "C", "D"]);
  });

  it("treats a zero or missing planned quantity as unknown, not zero", () => {
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [session("s", "Line 4")], [
      item("z", "s", 1, { planned_qty: 0 }),
      item("n", "s", 2, { planned_qty: null }),
    ], catalogue);
    expect(lines[3].input.jobs.map((j) => j.orderQty)).toEqual([null, null]);
  });

  it("passes no rates, events, windows or break times, even when the catalogue has a rate", () => {
    // ABEENG carries 720/h in sku_products. It is a line-class default, not a measured
    // rate, and must not reach the engine.
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [session("s", "Line 1")], [item("i", "s", 1, { sku_id: "sku-a" })], catalogue);
    const input = lines[0].input;
    expect(input.rates).toEqual([]);
    expect(input.events).toEqual([]);
    expect(input.eventSemantics).toBeNull();
    expect(input.breaks).toBeNull();
    expect(input.previousSku).toBeUndefined();
    expect(input.jobs[0]).not.toHaveProperty("plannedStart");

    const r = forecastShift(input);
    expect(r.status).toBe("insufficient_data");
    expect(r.expectedTotal).toBeNull();
    expect(r.jobs[0].rateStatus).toBe("missing");
  });

  it("lists every input it leaves empty, with who can supply it", () => {
    expect(MISSING_INPUTS.map((m) => m.key)).toEqual(["rates", "events", "breaks", "downtime"]);
    for (const m of MISSING_INPUTS) expect(m.owner.length).toBeGreaterThan(0);
  });
});

describe("lineGaps and setupMinutes", () => {
  const run = (items: SmartTargetItem[], previousSku?: string | null) => {
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [session("s", "Line 1")], items, catalogue);
    return forecastShift({ ...lines[0].input, previousSku });
  };

  it("names each missing-rate SKU once, however many jobs it has", () => {
    const r = run([item("a", "s", 1, { sku_id: "sku-a" }), item("b", "s", 2, { sku_id: "sku-a" }), item("c", "s", 3, { sku_id: "sku-b" })]);
    expect(lineGaps(r)).toEqual([
      "No rate for ABEENG, COL165SR.",
      "Job times cannot be worked out without a rate.",
    ]);
  });

  it("counts jobs with no SKU", () => {
    const r = run([item("a", "s", 1)]);
    expect(lineGaps(r)).toContain("1 job has no SKU.");
  });

  it("adds up changeover and mixing across the sequence", () => {
    // Previous SKU ABEENG: job 1 same SKU (0), job 2 same (0), job 3 change (25 + 30).
    const r = run([item("a", "s", 1, { sku_id: "sku-a" }), item("b", "s", 2, { sku_id: "sku-a" }), item("c", "s", 3, { sku_id: "sku-b" })], "ABEENG");
    expect(setupMinutes(r)).toBe(55);
  });
});

describe("previous SKU from the shift before (Q17)", () => {
  it("takes a DAY's starting SKU from the last job logged on the previous date's NIGHT", () => {
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [
      session("d", "Line 1"),
      session("n", "Line 1", { session_date: "2026-11-02", shift: "NIGHT" }),
      session("old", "Line 1", { session_date: "2026-11-02", shift: "DAY" }),
    ], [
      item("j", "d", 1, { sku_id: "sku-a" }),
      item("n1", "n", 1, { sku_id: "sku-a" }),
      item("n2", "n", 2, { sku_code_text: "COL165SR" }),
      item("o1", "old", 9, { sku_id: "sku-a" }),
    ], catalogue);
    expect(lines[0].input.previousSku).toBe("COL165SR");
    expect(lines[0].notes).toContain("SKU at shift start: COL165SR, the last job logged on the previous shift (provisional).");
    const r = forecastShift(lines[0].input);
    expect(r.jobs[0].transition).toBe("sku_change"); // COL165SR → ABEENG
  });

  it("takes a NIGHT's starting SKU from the same date's DAY", () => {
    const { lines } = buildShiftInputs("2026-11-03", "NIGHT", [
      session("n", "Line 2", { shift: "NIGHT" }),
      session("d", "Line 2"),
    ], [item("x", "n", 1, { sku_id: "sku-a" }), item("y", "d", 1, { sku_id: "sku-a" })], catalogue);
    expect(lines[1].input.previousSku).toBe("ABEENG");
    expect(forecastShift(lines[1].input).jobs[0].transition).toBe("same_sku");
  });

  it("stays unknown when the previous shift logged nothing", () => {
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [session("d", "Line 3")], [item("j", "d", 1, { sku_id: "sku-a" })], catalogue);
    expect(lines[2].input.previousSku).toBeUndefined();
  });
});

describe("consecutive rows of one SKU are one run", () => {
  it("merges them, adding the orders only when every row has one", () => {
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [session("s", "Line 5")], [
      item("a", "s", 1, { sku_id: "sku-a", planned_qty: 1000 }),
      item("b", "s", 2, { sku_code_text: "ABEENG", planned_qty: 500 }),
      item("c", "s", 3, { sku_id: "sku-b", planned_qty: 0 }),
      item("d", "s", 4, { sku_id: "sku-b", planned_qty: 300 }),
      item("e", "s", 5, { sku_id: "sku-a", planned_qty: 200 }),
    ], catalogue);
    expect(lines[4].input.jobs.map((j) => [j.jobId, j.sku, j.sequence, j.orderQty])).toEqual([
      ["a", "ABEENG", 1, 1500],
      ["c", "COL165SR", 2, null],
      ["e", "ABEENG", 3, 200],
    ]);
  });

  it("never merges rows with no SKU", () => {
    const { lines } = buildShiftInputs("2026-11-03", "DAY", [session("s", "Line 6")], [item("x", "s", 1), item("y", "s", 2)], catalogue);
    expect(lines[5].input.jobs).toHaveLength(2);
  });
});

describe("an off-plan SKU is actual output, not another planned job", () => {
  const cwCatalogue = buildSkuCatalogue([
    { id: "cw2cnc", code: "CW2CNC", name: "CRITICAL WHEY 2KG CHOCOLATE", target_per_hour: 0 },
    { id: "cw825cnc", code: "CW825CNC", name: "CRITICAL WHEY 825G CHOCOLATE", target_per_hour: 0 },
  ]);
  const todayItems = [
    item("plan", "day", 1, { sku_id: "cw2cnc", planned_qty: 2400, actual_qty: 1800, created_at: "2026-12-04T06:00:00Z", notes: "itouching:schedule" }),
    item("actual", "day", 2, { sku_id: "cw825cnc", planned_qty: 2400, actual_qty: 300, created_at: "2026-12-04T07:00:00Z", notes: "manual_sku" }),
  ];

  it("uses planned CW2CNC once, even if the old trigger gave manual CW825CNC a target", () => {
    const { lines } = buildShiftInputs("2026-12-04", "DAY", [session("day", "Line 5", { session_date: "2026-12-04" })], todayItems, cwCatalogue);
    expect(lines[4].input.jobs.map((j) => [j.sku, j.orderQty])).toEqual([["CW2CNC", 2400]]);
  });

  it("still knows CW825CNC really ran last when the Night shift starts", () => {
    const { lines } = buildShiftInputs("2026-12-04", "NIGHT", [session("day", "Line 5", { session_date: "2026-12-04" })], todayItems, cwCatalogue);
    expect(lines[4].input.previousSku).toBe("CW825CNC");
  });
});

describe("the order operators logged in", () => {
  // Line 5, night of 05/11: both rows have display_order 0, and the id of the first sorts last.
  const catalogue = buildSkuCatalogue([]);
  const logged = [
    { id: "z", session_id: "n", display_order: 0, sku_id: null, sku_code_text: "BEEFXP900OM", planned_qty: null, created_at: "2026-11-05T22:47:00Z" },
    { id: "a", session_id: "n", display_order: 0, sku_id: null, sku_code_text: "BEEFXPOM", planned_qty: null, created_at: "2026-11-06T01:45:00Z" },
  ];

  it("takes the last row logged as what the line was filling at handover", () => {
    const { lines } = buildShiftInputs("2026-11-06", "DAY", [{ id: "n", line: "Line 5", session_date: "2026-11-05", shift: "NIGHT", started_at: null }], logged, catalogue);
    expect(lines.find((l) => l.line === 5)?.input.previousSku).toBe("BEEFXPOM");
  });

  it("keeps a shift's jobs in the order they were logged", () => {
    const { lines } = buildShiftInputs("2026-11-05", "NIGHT", [{ id: "n", line: "Line 5", session_date: "2026-11-05", shift: "NIGHT", started_at: null }], logged, catalogue);
    expect(lines.find((l) => l.line === 5)?.input.jobs.map((j) => j.sku)).toEqual(["BEEFXP900OM", "BEEFXPOM"]);
  });
});
