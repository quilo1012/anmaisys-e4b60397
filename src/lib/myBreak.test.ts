import { describe, expect, it } from "vitest";
import { myBreakView, type MyBreakStatus } from "./myBreak";

const base: MyBreakStatus = {
  employee_id: "e1", state: "off", since: null, allowance_min: 75, used_min: 0, breaks: 0, shift_start: null, has_rota: true,
};

describe("myBreakView", () => {
  it("does not move a finished break between answers", () => {
    const v = myBreakView({ ...base, used_min: 13, breaks: 1 }, new Date("2026-12-18T23:00:00Z"), new Date("2026-12-18T23:20:00Z"));
    expect(v.onBreak).toBe(false);
    expect(v.usedMin).toBe(13);
    expect(v.leftMin).toBe(62);
    expect(v.over).toBe(false);
  });

  it("keeps counting a break in progress after the answer", () => {
    const v = myBreakView(
      { ...base, state: "break", since: "2026-12-18T22:55:00Z", used_min: 18, breaks: 2 },
      new Date("2026-12-18T23:00:00Z"),
      new Date("2026-12-18T23:10:00Z"),
    );
    expect(v.breakNowMin).toBe(15);
    expect(v.usedMin).toBe(28);
    expect(v.leftMin).toBe(47);
  });

  it("three breaks: inside the tolerance up to 90, over past it", () => {
    const inside = myBreakView({ ...base, state: "break", since: "2026-12-18T22:00:00Z", used_min: 80, breaks: 3 }, new Date(), new Date());
    expect(inside).toMatchObject({ over: false, standing: "tolerance", toleranceMin: 15, leftMin: -5 });
    const past = myBreakView({ ...base, state: "break", since: "2026-12-18T22:00:00Z", used_min: 91, breaks: 3 }, new Date(), new Date());
    expect(past).toMatchObject({ over: true, standing: "over", leftMin: -16 });
  });
});
