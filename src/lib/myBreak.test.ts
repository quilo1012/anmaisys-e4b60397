import { describe, expect, it } from "vitest";
import { MAX_EXTRA_MIN, myBreakFigures, myBreakView, type MyBreakStatus } from "./myBreak";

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

describe("myBreakFigures", () => {
  const at = new Date("2026-12-18T23:00:00Z");
  it("nothing taken: the whole allowance remains, no extra earned yet", () => {
    const f = myBreakFigures(myBreakView(base, at, at));
    expect(f).toMatchObject({ usedMin: 0, allowanceMin: 75, remainingMin: 75, extraEarnedMin: 0, extraLeftMin: 0, overByMin: 0, breaks: 0 });
  });
  it("two breaks, 40 min: 35 remain and 10 min extra is earned", () => {
    const f = myBreakFigures(myBreakView({ ...base, used_min: 40, breaks: 2 }, at, at));
    expect(f).toMatchObject({ remainingMin: 35, extraEarnedMin: 10, extraLeftMin: 10, overByMin: 0 });
  });
  it("past the allowance, the extra time is used next", () => {
    const f = myBreakFigures(myBreakView({ ...base, used_min: 80, breaks: 3 }, at, at));
    expect(f).toMatchObject({ remainingMin: 0, extraEarnedMin: 15, extraLeftMin: 10, overByMin: 0 });
  });
  it("past both, the minutes over are counted", () => {
    const f = myBreakFigures(myBreakView({ ...base, used_min: 95, breaks: 3 }, at, at));
    expect(f).toMatchObject({ remainingMin: 0, extraLeftMin: 0, overByMin: 5 });
  });
  it("extra time is never more than 15 min", () => {
    expect(MAX_EXTRA_MIN).toBe(15);
    expect(myBreakFigures(myBreakView({ ...base, used_min: 50, breaks: 5 }, at, at)).extraEarnedMin).toBe(15);
  });
});
