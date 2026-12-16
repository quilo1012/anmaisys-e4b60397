import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { SmartTargetView } from "./SmartTargetBlock";
import type { SmartLineTarget } from "@/hooks/useSmartLineTarget";

const target = (over: Partial<SmartLineTarget> = {}): SmartLineTarget => ({
  line: 2, held_back: false, expected_total: 5400, expected_per_hour: 490.9, status: "ok",
  jobs: [{ sku: "AFCIB", order: 6000, expected: 5400 }], notes: [], source: "ahead",
  frozen_at: "2026-11-06T05:30:00Z", ...over,
});
const show = (t: SmartLineTarget | null, logged: string[] = []) =>
  render(<SmartTargetView state={t ? { kind: "target", target: t } : { kind: "none" }} loggedCodes={logged} />);

describe("the Smart Target on the line tablet", () => {
  it("shows the number made before the shift, per hour, and when it was set", () => {
    show(target());
    expect(screen.getByText("5,400")).toBeInTheDocument();
    expect(screen.getByText(/491 per hour · provisional/)).toBeInTheDocument();
    expect(screen.getByText(/Smart Target · set 05:30/)).toBeInTheDocument();
  });

  it("keeps the number and says the plan changed when an unplanned product is logged (Q40a)", () => {
    show(target(), ["AFCIB", "CARBBM"]);
    expect(screen.getByText("5,400")).toBeInTheDocument();
    expect(screen.getByText(/Plan changed since 05:30: CARBBM was not in it\. The target stays as set\./)).toBeInTheDocument();
  });

  it("never shows a number for a held-back line, nor for a line with no iTouch jobs", () => {
    show(target({ held_back: true, expected_total: null, jobs: [] }));
    expect(screen.getByText(/still being measured/)).toBeInTheDocument();
    show(target({ status: "no_itouch_jobs", expected_total: null, jobs: [] }));
    expect(screen.getByText(/No jobs were in iTouch before the shift/)).toBeInTheDocument();
  });

  it("shows a wide-margin line's number, with the caution beside it", () => {
    show(target({ line: 3, expected_total: 2903 }));
    expect(screen.getByText("2,903")).toBeInTheDocument();
    expect(screen.getByText(/usually misses by about 22%/)).toBeInTheDocument();
  });

  it("says so when no target was made, and shows nothing before BLOCO 149", () => {
    show(null);
    expect(screen.getByText("Not made for this shift.")).toBeInTheDocument();
    const { container } = render(<SmartTargetView state={{ kind: "not_installed" }} loggedCodes={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("halfway through, shows the revised number first and the one from before the shift beside it (BLOCO 170)", () => {
    show(target({
      line: 3, expected_total: 6094, jobs: [{ sku: "GREENS150AB", order: 8333, expected: 6094 }],
      revised_total: 3550, revised_per_hour: 295.8, revised_status: "ok",
      revised_jobs: [{ sku: "GREENS150AB", order: 398, expected: 398 }, { sku: "COLMAR", order: 22200, expected: 3152 }],
      revised_notes: [], revised_at: "2026-12-14T12:00:40Z",
    }), ["COLMAR"]);
    expect(screen.getByText("3,550")).toBeInTheDocument();
    expect(screen.getByText(/Smart Target · revised 12:00/)).toBeInTheDocument();
    expect(screen.getByText(/Before the shift \(05:30\): 6,094/)).toBeInTheDocument();
    // Marine Collagen is in the revised plan, so the plan has not changed since 12:00.
    expect(screen.queryByText(/Plan changed/)).not.toBeInTheDocument();
  });

  it("keeps the number from before the shift when there is no revision, or one without a number", () => {
    show(target({ revised_total: null, revised_at: "2026-12-14T12:00:40Z", revised_status: "insufficient_data" }));
    expect(screen.getByText("5,400")).toBeInTheDocument();
    expect(screen.queryByText(/revised/)).not.toBeInTheDocument();
  });

  it("never shows a revised number for a held-back line", () => {
    show(target({ held_back: true, expected_total: null, jobs: [], revised_total: null, revised_at: "2026-12-14T12:00:40Z" }));
    expect(screen.getByText(/still being measured/)).toBeInTheDocument();
  });

  it("before 07:15 says when the target comes, not that it was never made (16/12)", () => {
    render(<SmartTargetView state={{ kind: "none" }} loggedCodes={[]} beforeTarget="07:15" />);
    expect(screen.getByText("Made at 07:15, once iTouch is up to date.")).toBeInTheDocument();
  });
});
