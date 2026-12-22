import { describe, it, expect } from "vitest";
import { checkLeaveRequest } from "./leaveRequestForm";

const MON_THU = [1, 2, 3, 4];
const TODAY = "2026-12-21"; // a Monday

describe("checkLeaveRequest", () => {
  it("counts working days on the person's own pattern", () => {
    const c = checkLeaveRequest("2027-01-11", "2027-01-17", TODAY, MON_THU, "holiday", 20);
    expect(c.problem).toBeNull();
    expect(c.days?.workingDays).toBe(4);
    expect(c.warning).toBeNull();
  });
  it("refuses past dates and backwards ranges", () => {
    expect(checkLeaveRequest("2026-12-20", "2026-12-22", TODAY, MON_THU, "holiday", 20).problem).toMatch(/today or later/);
    expect(checkLeaveRequest("2027-01-12", "2027-01-11", TODAY, MON_THU, "holiday", 20).problem).toMatch(/before the first/);
  });
  it("refuses days with no shift on them", () => {
    expect(checkLeaveRequest("2027-01-15", "2027-01-17", TODAY, MON_THU, "holiday", 20).problem).toMatch(/not rostered/);
  });
  it("warns, but does not refuse, under 14 days' notice", () => {
    const c = checkLeaveRequest("2026-12-28", "2026-12-28", TODAY, MON_THU, "holiday", 20);
    expect(c.problem).toBeNull();
    expect(c.warning).toMatch(/14 days' notice/);
  });
  it("warns when holiday asked for is more than what is left", () => {
    expect(checkLeaveRequest("2027-02-01", "2027-02-11", TODAY, MON_THU, "holiday", 3).warning).toMatch(/you have 3 left/);
    expect(checkLeaveRequest("2027-02-01", "2027-02-11", TODAY, MON_THU, "unpaid", 3).warning).toBeNull();
  });
  it("with no pattern on file it still sends, and the count is left to the office", () => {
    const c = checkLeaveRequest("2027-02-01", "2027-02-02", TODAY, null, "holiday", null);
    expect(c.problem).toBeNull();
    expect(c.days?.workingDays).toBeNull();
  });
});
