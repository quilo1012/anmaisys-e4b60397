/**
 * Clock & breaks → By employee (BLOCO 190): Daniel's 18:27 break after an 18:00 shift
 * end shows as Outside shift +27 min, the employee is red, and a supervisor reviews it
 * with a justification through breaks_review_occurrence.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const db = vi.hoisted(() => ({ calls: [] as [string, Record<string, unknown>][] }));
vi.mock("@/integrations/supabase/client", () => {
  const d = (hm: string) => `2026-12-19T${hm}:00.000Z`;
  const rows = [
    { work_date: "2026-12-19", shift: "Day", line: "Line 1", line_kind: null, board_status: "assigned", employee_id: "daniel",
      full_name: "Daniel", department: "Production", break_start: d("18:27"), break_end: d("18:40"), minutes: 13,
      start_how: "fob", end_how: "fob", start_note: null, end_note: null, allowance_min: 75, start_id: "p1", end_id: "p2" },
  ];
  const windows = [{ employee_id: "daniel", work_date: "2026-12-19", rota_start: d("06:00"), rota_end: d("18:00"), overtime_start: null, overtime_end: null }];
  const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: { id: true, near_shift_end_min: 10, recurring_count: 3, recurring_days: 30 }, error: null }) };
  return {
    supabase: {
      from: () => chain,
      rpc: async (name: string, args: Record<string, unknown>) => {
        db.calls.push([name, args]);
        if (name === "breaks_report") return { data: rows, error: null };
        if (name === "breaks_shift_windows") return { data: windows, error: null };
        if (name === "breaks_occurrence_reviews") return { data: [], error: null };
        if (name === "breaks_review_occurrence") return { data: "r1", error: null };
        return { data: null, error: null };
      },
    },
  };
});

import { BreakComplianceByEmployee } from "./BreakComplianceByEmployee";

describe("By employee", () => {
  // The default range is the last 30 days, so the clock is pinned to the day after the break.
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); vi.setSystemTime(new Date("2026-12-20T20:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); });

  it("flags Daniel's break after the shift and lets a supervisor review it", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><BreakComplianceByEmployee canManage onOpenPerson={() => {}} /></QueryClientProvider>);

    const row = await screen.findByRole("button", { name: /Daniel/ });
    expect(screen.getByText("1 open")).toBeInTheDocument();
    fireEvent.click(row);

    expect(await screen.findByText("Employee Break Tracker")).toBeInTheDocument();
    expect(screen.getByText("Requires attention")).toBeInTheDocument();
    expect(screen.getAllByText("Outside shift +27 min").length).toBeGreaterThan(0);
    expect(screen.getByText("Difference: 27 min after shift end")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /Review/ })[0]);
    fireEvent.change(await screen.findByPlaceholderText(/Why, and who authorised it/), { target: { value: "Supervisor asked him to finish the batch" } });
    fireEvent.click(screen.getByRole("button", { name: /Save review/ }));

    await waitFor(() => expect(db.calls.find(([n]) => n === "breaks_review_occurrence")?.[1]).toEqual({
      p_employee: "daniel", p_work_date: "2026-12-19", p_key: "p1:outside_shift", p_kind: "outside_shift",
      p_status: "approved", p_justification: "Supervisor asked him to finish the batch",
    }));
  });
});
