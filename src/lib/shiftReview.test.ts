import { describe, it, expect } from "vitest";
import { reviewSummary, type ShiftReviewRow } from "./shiftReview";

const row = (o: Partial<ShiftReviewRow> = {}): ShiftReviewRow => ({
  line: 3, target: 6094, actual: 3016, adjusted: 1892, maintenance_loss: 681,
  gross_minutes: 720, planned_minutes: 380, maintenance_minutes: 90, waiting_minutes: 0, waiting_usual: 30, waiting_loss: 0,
  running_minutes: 210, speed_vs_usual: 22.6, crew: 5, crew_usual: 4, pace_shifts: 15, untimed: null, ...o,
});

describe("the adjusted target at the end of the shift (16/12)", () => {
  it("Line 3, 14/12: shows the maintenance loss apart and why the line was off its adjusted target", () => {
    const s = reviewSummary(row())!;
    expect(s.adjusted).toBe(1892);
    expect(s.maintenance).toBe(-681);
    expect(s.vsAdjusted).toBe(59.4);
    expect(s.onAdjusted).toBe(false);
    expect(s.lines).toEqual([
      "Maintenance: 90 min stopped, about 681 lost. Not counted against the line.",
      "Made 1,124 over the adjusted target (+59.4%).",
      "While running, 23% faster than usual for these products (210 min running).",
      "Crew: 5 on the Headcount, usual 4.",
    ]);
  });

  it("within ±3% says so and gives no reasons", () => {
    const s = reviewSummary(row({ actual: 1930, maintenance_minutes: 0, maintenance_loss: 0 }))!;
    expect(s.onAdjusted).toBe(true);
    expect(s.lines).toEqual(["Made 1,930, within 3% of the adjusted target."]);
  });

  it("under target: names extra waiting, slow running and a short crew", () => {
    const s = reviewSummary(row({ actual: 1500, maintenance_minutes: 0, maintenance_loss: 0, waiting_minutes: 70, waiting_usual: 20, waiting_loss: 210, speed_vs_usual: -12.4, crew: 3, crew_usual: 4 }))!;
    expect(s.lines).toEqual([
      "Made 392 under the adjusted target (-20.7%).",
      "Waiting (quality, warehouse, alarms): 70 min, usual 20, about 210 lost.",
      "While running, 12% slower than usual for these products (210 min running).",
      "Crew: 3 on the Headcount, usual 4.",
    ]);
  });

  it("gives no adjusted target without cycle times or without enough earlier shifts, and still shows maintenance", () => {
    const a = reviewSummary(row({ untimed: ["NEWSKU"], adjusted: null }))!;
    expect(a.adjusted).toBeNull();
    expect(a.lines[0]).toBe("No adjusted target: no iTouch cycle time for NEWSKU.");
    expect(a.lines).toContain("Maintenance: 90 min stopped, about 681 lost. Not counted against the line.");
    const b = reviewSummary(row({ pace_shifts: 3 }))!;
    expect(b.adjusted).toBeNull();
    expect(b.vsAdjusted).toBeNull();
    expect(b.lines[0]).toMatch(/only 3 earlier shifts/);
  });

  it("nothing at all without a row", () => {
    expect(reviewSummary(null)).toBeNull();
  });
});
