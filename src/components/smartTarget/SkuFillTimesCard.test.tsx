import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { SkuFillTimesCard } from "./SkuFillTimesCard";

const mocks = vi.hoisted(() => ({ save: vi.fn(), rows: Array.from({ length: 205 }, (_, i) => ({ id: String(i), machine_name: "Line 6", sku_code: `SKU${String(i).padStart(3, "0")}`, product_description: "Whey 2KG", imported_current_seconds: null, suggested_seconds: 7.8, median_seconds: 8, sample_shifts: 3, approved_seconds: null, time_basis: "unconfirmed", units_per_cycle: null })) }));
vi.mock("@/hooks/useSkuFillTimes", () => ({
  useSkuFillTimes: () => ({ data: mocks.rows, isLoading: false }),
  useApproveSkuFillTime: () => ({ mutateAsync: mocks.save, isPending: false }),
}));
vi.mock("@/hooks/useItouchCycles", () => ({ useItouchCycles: () => ({ data: { records: [] } }) }));

beforeEach(() => { cleanup(); mocks.save.mockReset(); mocks.save.mockResolvedValue(undefined); });
describe("paged SKU approval", () => {
  it("makes all 205 SKUs accessible in pages of 100 and finds rows beyond the first page", async () => {
    render(<SkuFillTimesCard />);
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(100);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(200);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(205);
    fireEvent.change(screen.getByPlaceholderText("SKU or product…"), { target: { value: "SKU204" } });
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ id: "204", approved_seconds: 7.8, time_basis: "per_cycle", units_per_cycle: 1 }));
  });
  it("keeps editing and approval values attached to their original SKU after paging", async () => {
    render(<SkuFillTimesCard />);
    fireEvent.change(screen.getByLabelText("SKU000 approved seconds"), { target: { value: "9.25" } });
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]);
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ id: "0", approved_seconds: 9.25, time_basis: "per_cycle", units_per_cycle: 1 }));
  });
});