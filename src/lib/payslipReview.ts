export interface ReviewPeriod { id: string; name: string; start_date: string; end_date: string }

/** Only a known full payroll period may be selected by a notification link. */
export function payslipReviewPeriod(search: string, periods: readonly ReviewPeriod[]): ReviewPeriod | null {
  const params = new URLSearchParams(search);
  if (params.get("payslip") !== "1") return null;
  return periods.find(p => p.start_date === params.get("from") && p.end_date === params.get("to")) ?? null;
}
