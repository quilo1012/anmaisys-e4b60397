import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { RagSyncConfirmDialog } from "@/components/rag/RagSyncConfirmDialog";
import { RagSyncResultDialog } from "@/components/rag/RagSyncResultDialog";
import type { ConfirmationNeeded, SyncResult } from "@/lib/ragSharePointSync";

const base = { entry_date: "2026-12-11", old_source: "manual" };
const confirmation = (expiresAt: string | null): ConfirmationNeeded => ({
  kind: "confirm",
  weekStart: "2026-12-07",
  reason: "not_confirmed",
  message: "Confirmation needed. 2 manually entered values, 1 actual taken from floor data and 1 actual of uncertain origin would be replaced by different SharePoint values. Nothing has been saved.",
  token: "6f1c2b8e-4a1d-4c3e-9b7a-2d5e8f0a1b3c",
  expiresAt,
  groups: {
    manual_plans: { label: "Manually entered plans", description: "Plan values typed in the app.", items: [
      { ...base, line: "Line 4", shift: "DAY", field: "plan_qty", old: 10000, new: 10500, set_by: "Pat Planner at 2026-12-11 14:01" }] },
    manual_actuals: { label: "Manually entered actuals", description: "Actual values typed in the app; no floor data exists for these shifts.", items: [
      { ...base, line: "Line 3", shift: "NIGHT", field: "actual_qty", old: 30, new: 31, floor_total: 0 }] },
    floor_actuals: { label: "Actuals from floor data", description: "Actual values calculated automatically from InTouch / floor production records (not typed by anyone).", items: [
      { ...base, line: "Line 2", shift: "NIGHT", field: "actual_qty", old: 4182, new: 4200, floor_total: 4182 }] },
    unverified_actuals: { label: "Actuals of uncertain origin", description: "Actual values that differ from the current floor total.", items: [
      { ...base, line: "Line 5", shift: "NIGHT", field: "actual_qty", old: 30, new: 32, floor_total: 99 }] },
  },
});

describe("RagSyncConfirmDialog", () => {
  it("keeps typed values apart from floor-derived ones and says nothing is saved yet", () => {
    const later = new Date(Date.now() + 9 * 60_000).toISOString();
    render(<RagSyncConfirmDialog confirmation={confirmation(later)} weekLabel="w/c 07 Dec 2026" busy={false} onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByText(/Nothing has been saved/)).toBeInTheDocument();
    const plans = screen.getByRole("region", { name: "Manually entered plans" });
    expect(within(plans).getByText("Line 4")).toBeInTheDocument();
    expect(within(plans).getByText(/Set by Pat Planner/)).toBeInTheDocument();
    const floor = screen.getByRole("region", { name: "Actuals from floor data" });
    expect(within(floor).getByText(/not typed by anyone/)).toBeInTheDocument();
    expect(within(floor).getByText("Line 2")).toBeInTheDocument();
    expect(within(floor).queryByText("Line 4")).toBeNull();
    expect(within(screen.getByRole("region", { name: "Actuals of uncertain origin" })).getByText(/Floor total 99/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Manually entered actuals" })).getByText(/No floor data/)).toBeInTheDocument();
    expect(screen.getByText(/valid for 8:5\d|valid for 9:00/)).toBeInTheDocument();
  });

  it("sends the token only when the person confirms; cancel changes nothing", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<RagSyncConfirmDialog confirmation={confirmation(new Date(Date.now() + 60_000).toISOString())} weekLabel="w" busy={false} onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: /Cancel — change nothing/ }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Replace 4 values and sync" }));
    expect(onConfirm).toHaveBeenCalledWith("6f1c2b8e-4a1d-4c3e-9b7a-2d5e8f0a1b3c");
  });

  it("cannot be confirmed once expired, or while a request is running", () => {
    const { rerender } = render(<RagSyncConfirmDialog confirmation={confirmation(new Date(Date.now() - 1000).toISOString())} weekLabel="w" busy={false} onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByText(/has expired/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Replace 4 values/ })).toBeDisabled();
    rerender(<RagSyncConfirmDialog confirmation={confirmation(new Date(Date.now() + 60_000).toISOString())} weekLabel="w" busy onConfirm={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("button", { name: "Syncing…" })).toBeDisabled();
  });
});

const result = (over: Partial<SyncResult> = {}): SyncResult => ({
  kind: "result", weekStart: "2026-12-07", status: "success", message: null,
  counts: { received: 49, inserted: 1, updated: 3, unchanged: 94, skipped: 2, failed: 0, fields_not_stored: 0 },
  fields: { sharepoint_values_updated: 2, manual_values_overwritten: 1, floor_values_replaced: 1, actuals_recalculated_from_floor: 1 },
  manualOverwriteConfirmed: true, auditId: "aud-1",
  skipped: [{ entry_date: "2026-12-07", line: "Gel Packing", shift: "DAY", reason: "line not configured for SharePoint sync" }],
  failed: [], warnings: [], ...over,
});

describe("RagSyncResultDialog", () => {
  it("shows the counts, what changed by kind, and the comment outcome", () => {
    render(<RagSyncResultDialog outcome={result()} comments={{ status: "done", added: 2, filledBlank: 0, keptExisting: 3 }} weekLabel="w/c 07 Dec 2026" onClose={() => {}} />);
    expect(screen.getByTestId("rag-sync-status")).toHaveTextContent("Synced from SharePoint");
    const counts = screen.getByTestId("rag-sync-counts");
    expect(within(counts).getByText("Updated").nextSibling).toHaveTextContent("3");
    expect(screen.getByText(/Manually entered values replaced/)).toBeInTheDocument();
    expect(screen.getByText(/Floor-data actuals replaced/)).toBeInTheDocument();
    expect(screen.getByText(/recalculated from floor data/)).toBeInTheDocument();
    expect(screen.getByText(/3 existing comments kept as typed/)).toBeInTheDocument();
    expect(screen.getByText(/Skipped \(1\)/)).toBeInTheDocument();
  });

  it("never reads 'Synced' for a partial or failed sync, and lists what was not saved", () => {
    const { rerender } = render(<RagSyncResultDialog outcome={result({ status: "partial", message: "Sync partial: 1 shift entry could not be saved.",
      counts: { received: 49, inserted: 0, updated: 2, unchanged: 94, skipped: 0, failed: 1 },
      failed: [{ entry_date: "2026-12-09", line: "Line 2", shift: "DAY", reason: "simulated failure" }] })} comments={null} weekLabel="w" onClose={() => {}} />);
    expect(screen.getByTestId("rag-sync-status")).toHaveTextContent("Partly synced");
    expect(screen.getByText(/simulated failure/)).toBeInTheDocument();
    rerender(<RagSyncResultDialog outcome={{ kind: "error", weekStart: "2026-12-07", code: "sync_in_progress", message: "A sync for this week is already running.", nothingSaved: true }} comments={null} weekLabel="w" onClose={() => {}} />);
    expect(screen.getByTestId("rag-sync-status")).toHaveTextContent("Not synced");
    expect(screen.getByText(/already running\. Nothing was saved\./)).toBeInTheDocument();
  });
});
