import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  update: vi.fn(), eq: vi.fn(), select: vi.fn(), error: vi.fn(), success: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ update: h.update }) },
}));
vi.mock("sonner", () => ({ toast: { error: h.error, success: h.success } }));

import { EditEntitlementDialog } from "./EditEntitlementDialog";

const row = { id: "p1", name: "Saturday & Sunday & Monday", people: 1, total: null, bankHols: true };
const open = (entitlement: Parameters<typeof EditEntitlementDialog>[0]["entitlement"] = row) => {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<EditEntitlementDialog entitlement={entitlement} onClose={onClose} onSaved={onSaved} />);
  return { onClose, onSaved, input: screen.getByLabelText(/Annual leave total/) as HTMLInputElement };
};
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

beforeEach(() => {
  vi.clearAllMocks();
  h.update.mockReturnValue({ eq: h.eq });
  h.eq.mockReturnValue({ select: h.select });
  h.select.mockResolvedValue({ data: [{ id: "p1" }], error: null });
});

describe("EditEntitlementDialog", () => {
  it("fills in a pattern that was still to confirm, on its own row", async () => {
    const { onClose, onSaved, input } = open();
    expect(input.value).toBe("");
    fireEvent.change(input, { target: { value: "17" } });
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.update).toHaveBeenCalledWith({ name: row.name, annual_leave_days: 17, leave_includes_bank_holidays: true });
    expect(h.eq).toHaveBeenCalledWith("id", "p1");
    expect(onSaved).toHaveBeenCalled();
  });

  it("starts from the saved figure, and blank goes back to to-confirm rather than zero", async () => {
    const { input } = open({ ...row, total: 22.5 });
    expect(input.value).toBe("22.5");
    fireEvent.change(input, { target: { value: "" } });
    save();
    await waitFor(() => expect(h.update).toHaveBeenCalledWith(expect.objectContaining({ annual_leave_days: null })));
  });

  it("renames the pattern on the same row", async () => {
    const { onClose } = open();
    fireEvent.change(screen.getByLabelText("Pattern name"), { target: { value: "  Sat–Mon days " } });
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.update).toHaveBeenCalledWith(expect.objectContaining({ name: "Sat–Mon days" }));
    expect(h.eq).toHaveBeenCalledWith("id", "p1");
  });

  it("does not send an empty name", () => {
    open();
    fireEvent.change(screen.getByLabelText("Pattern name"), { target: { value: "  " } });
    save();
    expect(h.update).not.toHaveBeenCalled();
    expect(h.error).toHaveBeenCalled();
  });

  it("says so when another pattern already has the name", async () => {
    h.select.mockResolvedValue({ data: null, error: { code: "23505", message: "duplicate key" } });
    const { onClose } = open();
    save();
    await waitFor(() => expect(h.error).toHaveBeenCalledWith(expect.stringContaining("already a pattern called")));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not send a negative total", () => {
    const { input } = open();
    fireEvent.change(input, { target: { value: "-1" } });
    save();
    expect(h.update).not.toHaveBeenCalled();
    expect(h.error).toHaveBeenCalled();
  });

  it("does not claim a save the database refused", async () => {
    h.select.mockResolvedValue({ data: [], error: null });
    const { onClose } = open();
    save();
    await waitFor(() => expect(h.error).toHaveBeenCalled());
    expect(h.success).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
