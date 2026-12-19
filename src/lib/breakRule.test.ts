import { describe, expect, it } from "vitest";
import { breakLimitMin, breakStanding, isOverBreakLimit, toleranceMin } from "./breakRule";

describe("75 minutes plus 5 of tolerance per break, up to three breaks", () => {
  it("each break earns 5 minutes, never more than three of them", () => {
    expect([0, 1, 2, 3, 4, 7].map(toleranceMin)).toEqual([0, 5, 10, 15, 15, 15]);
    expect(breakLimitMin(75, 3)).toBe(90);
    expect(breakLimitMin(75, 1)).toBe(80);
  });

  it("three breaks: red only past 90", () => {
    expect(breakStanding(75, 75, 3)).toBe("within");
    expect(breakStanding(84, 75, 3)).toBe("tolerance");
    expect(breakStanding(90, 75, 3)).toBe("tolerance");
    expect(breakStanding(91, 75, 3)).toBe("over");
  });

  it("one long break: red past 80", () => {
    expect(isOverBreakLimit(80, 75, 1)).toBe(false);
    expect(isOverBreakLimit(81, 75, 1)).toBe(true);
  });

  it("a short-shift allowance works the same way", () => {
    expect(breakStanding(64, 60, 1)).toBe("tolerance");
    expect(breakStanding(66, 60, 1)).toBe("over");
  });
});
