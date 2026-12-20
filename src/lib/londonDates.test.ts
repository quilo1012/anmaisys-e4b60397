import { describe, it, expect } from "vitest";
import { addDays, dayLabel, daysBetween, londonDay, londonInputToIso, londonInputValue } from "./londonDates";

describe("datetime-local boxes are London time, whatever the device's zone", () => {
  it("winter: London is UTC", () => {
    expect(londonInputValue("2026-12-20T18:27:00Z")).toBe("2026-12-20T18:27");
    expect(londonInputToIso("2026-12-20T18:27")).toBe("2026-12-20T18:27:00.000Z");
  });
  it("summer: London is UTC+1", () => {
    expect(londonInputValue("2026-07-01T17:27:00Z")).toBe("2026-07-01T18:27");
    expect(londonInputToIso("2026-07-01T18:27")).toBe("2026-07-01T17:27:00.000Z");
  });
  it("round-trips across the night a shift crosses midnight", () => {
    for (const iso of ["2026-12-21T02:05:00.000Z", "2026-03-29T00:30:00.000Z", "2026-10-25T03:15:00.000Z"]) {
      expect(londonInputToIso(londonInputValue(iso))).toBe(iso);
    }
  });
  it("an empty or broken box is nothing, not now", () => {
    expect(londonInputToIso("")).toBeNull();
    expect(londonInputToIso("not a date")).toBeNull();
    expect(londonInputValue(null)).toBe("");
  });
});

describe("calendar helpers", () => {
  it("move whole days and count them", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-12-14", "2026-12-20")).toBe(6);
  });
  it("the London day of an instant just after midnight in summer", () => {
    expect(londonDay(new Date("2026-07-01T23:30:00Z"))).toBe("2026-07-02");
  });
  it("labels a working date", () => {
    expect(dayLabel("2026-12-20")).toBe("Sun 20 Dec");
  });
});
