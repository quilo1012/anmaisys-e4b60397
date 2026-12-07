import { describe, it, expect } from "vitest";
import { payslipReviewPeriod } from "./payslipReview";
const period = { id: "oct", name: "October", start_date: "2026-10-12", end_date: "2026-11-08" };
describe("payslip review links", () => {
  it("selects the exact notified pay period", () => {
    expect(payslipReviewPeriod("?from=2026-10-12&to=2026-11-08&payslip=1", [period])).toEqual(period);
  });
  it("does not open an arbitrary or partially matched period", () => {
    expect(payslipReviewPeriod("?from=2026-10-12&to=2026-11-09&payslip=1", [period])).toBeNull();
    expect(payslipReviewPeriod("?from=2026-10-12&to=2026-11-08", [period])).toBeNull();
  });
});
