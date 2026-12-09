import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const db = vi.hoisted(() => ({
  upsert: vi.fn(),
  remove: vi.fn(),
  firstEq: vi.fn(),
  secondEq: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "manager-1" } } }) },
    from: () => ({
      upsert: db.upsert,
      delete: () => {
        db.remove();
        const chain = { eq: db.firstEq };
        db.firstEq.mockReturnValue({ eq: db.secondEq });
        return chain;
      },
    }),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { FinanceCloseCommentDialog } from "@/components/workforce/FinanceCloseCommentDialog";

function renderDialog(comment: string | null, onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <FinanceCloseCommentDialog
        periodId="period-1"
        person={{ employeeId: "employee-1", name: "Ana Silva", comment }}
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
  return onClose;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.upsert.mockResolvedValue({ error: null });
  db.secondEq.mockResolvedValue({ error: null });
});

describe("Finance Close employee comment", () => {
  it("saves one trimmed comment for the selected employee and period before closing", async () => {
    const onClose = renderDialog("Old note");
    const box = screen.getByLabelText("Comment");
    fireEvent.change(box, { target: { value: "  Checked with payroll  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save comment" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(db.upsert).toHaveBeenCalledWith({
      period_id: "period-1",
      employee_id: "employee-1",
      comment: "Checked with payroll",
      updated_by: "manager-1",
    }, { onConflict: "period_id,employee_id" });
  });

  it("removes the period comment when saved empty", async () => {
    const onClose = renderDialog("Old note");
    fireEvent.change(screen.getByLabelText("Comment"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Save comment" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(db.remove).toHaveBeenCalledOnce();
    expect(db.firstEq).toHaveBeenCalledWith("period_id", "period-1");
    expect(db.secondEq).toHaveBeenCalledWith("employee_id", "employee-1");
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("keeps the dialog open when the database refuses the save", async () => {
    db.upsert.mockResolvedValue({ error: { code: "42501", message: "Not authorised" } });
    const onClose = renderDialog(null);
    fireEvent.change(screen.getByLabelText("Comment"), { target: { value: "Check this" } });
    fireEvent.click(screen.getByRole("button", { name: "Save comment" }));

    await waitFor(() => expect(db.upsert).toHaveBeenCalledOnce());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
