/**
 * The Production dashboard: the board's own figures, each section behind the action of
 * the screen it comes from, and every card opening the records it counted.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/operationalShift", () => ({
  currentShift: () => ({ operationalDate: "2026-10-14", shift: "Day" }),
}));

const state = vi.hoisted(() => ({
  role: "admin" as string,
  allocError: null as Error | null,
  calls: { allocations: 0, overtime: 0, report: 0 },
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: state.role, user: { id: "u" } }) }));

const areas = [
  { id: "l1", name: "Line 1", kind: "production", section: "", department: null, sort_order: 1, active: true },
  { id: "wh", name: "Warehouse", kind: "support", section: "", department: null, sort_order: 2, active: true },
];
const alloc = (employee_id: string, status: string, area_id: string | null = null) =>
  ({ id: employee_id, on_date: "2026-10-14", shift: "Day", employee_id, area_id, status });

vi.mock("@/hooks/useHeadcount", () => ({
  useHeadcountAreas: () => ({ data: areas, isLoading: false }),
  useShiftRoster: (shift: string) => ({
    data: shift === "Day" ? ["a", "b", "c", "d", "e"].map((id) => ({ id })) : [{ id: "n1" }],
    boardById: new Map(["a", "b", "c", "d", "e", "f", "g", "n1"].map((id) => [id, { id, full_name: `Person ${id}` }])),
    isLoading: false,
  }),
  useAllocations: (_d: string, shift: string) => {
    state.calls.allocations += 1;
    return {
      data: shift === "Day" ? [alloc("a", "assigned", "l1"), alloc("b", "assigned", "wh"), alloc("c", "sick"), alloc("f", "overtime", "l1"), alloc("g", "overtime")] : [alloc("n1", "assigned", "l1")],
      isLoading: false,
      error: state.allocError,
    };
  },
  useBoardTrend: () => ({ data: { rows: [], drawableOn: () => true }, isLoading: false, error: null, refetch: vi.fn() }),
}));
vi.mock("@/hooks/useOvertimeRequests", () => ({
  useOvertimeRequestsBetween: () => {
    state.calls.overtime += 1;
    return { data: [], isLoading: false, error: null, refetch: vi.fn() };
  },
  useOvertimeResponsesFor: () => ({ data: [], isLoading: false, error: null }),
  useOvertimeOutcomesFor: () => ({ data: [] }),
}));
vi.mock("@/hooks/useReportSummary", () => ({
  useReportSummary: () => {
    state.calls.report += 1;
    return {
      data: {
        production: {
          plan: 1000, actual: 900, efficiencyPct: 90, days: 5,
          byLine: [
            { line: "Line 1", plan: 600, actual: 600, downtimeMin: 0 },
            { line: "Line 2", plan: 400, actual: 300, downtimeMin: 95 },
          ],
          byDay: [{ date: "2026-10-13", plan: 500, actual: 450 }, { date: "2026-10-14", plan: 500, actual: 450 }],
        },
        downtime: { minutes: 95, stops: 3, worstLine: "Line 2", worstMinutes: 95 },
        maintenance: { raised: 0, closed: 0, avgResponseMin: null, avgRepairMin: null },
        quality: { total: 2, open: 1, critical: 0 },
      },
      isLoading: false, error: null, refetch: vi.fn(),
    };
  },
}));

import ProductionDashboardPage from "@/pages/dashboard/ProductionDashboardPage";

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/dashboard/departments/production"]}>
        <Routes>
          <Route path="/dashboard/departments/production" element={<ProductionDashboardPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.role = "admin";
  state.allocError = null;
  state.calls = { allocations: 0, overtime: 0, report: 0 };
});

describe("Production dashboard", () => {
  it("adds the board up by the board's rules, both shifts", () => {
    renderPage();
    const staffing = screen.getByRole("region", { name: /Staffing/ });
    // Day: a, b working; f on overtime on Line 1; c sick; d, e due in with no row.
    // Night: n1 working. Overtime on a line is in production, as on the board.
    expect(staffing).toHaveTextContent(/of 6 due in are working/);
    expect(staffing).toHaveTextContent("in production: 3 on lines, 1 support");
    expect(staffing).toHaveTextContent(/Away\s*1\s*1 sick\s*0 holiday\s*0 unpaid/);
    expect(staffing).toHaveTextContent(/Not placed\s*2/);
    expect(staffing).toHaveTextContent(/Overtime\s*2/);
  });

  it("names everybody on overtime, the ones with no line yet included", () => {
    renderPage();
    const staffing = screen.getByRole("region", { name: /Staffing/ });
    expect(staffing).toHaveTextContent("On overtime · 2");
    expect(within(staffing).getByText("Person f").closest("li")).toHaveTextContent("Line 1");
    expect(within(staffing).getByText("Person g").closest("li")).toHaveTextContent("No line yet");
    expect(staffing).toHaveTextContent("1 still in the Overtime block with no line yet.");
  });

  it("opens the board on the day it counted", () => {
    renderPage();
    fireEvent.click(within(screen.getByRole("region", { name: /Staffing/ })).getByRole("link", { name: "Place the 2 on the board" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/dashboard/headcount?date=2026-10-14&shift=Split");
  });

  it("keeps staffing and output, and has no overtime section", () => {
    renderPage();
    expect(screen.queryByText("Needs attention")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Staffing/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /In the period/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^Overtime/ })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Output/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Go to" })).toBeInTheDocument();
    expect(state.calls.overtime).toBe(0);
  });

  it("shows output against plan from RAG Weekly, per line", () => {
    renderPage();
    const hero = screen.getByRole("region", { name: /Made 900 units of 1,000 planned/ });
    expect(within(hero).getByText("90%")).toBeInTheDocument();
    expect(hero).toHaveTextContent("100 short of plan");
    const row2 = within(screen.getByRole("region", { name: "Lines against plan" })).getByRole("row", { name: /Line 2/ });
    expect(row2).toHaveTextContent("75%");
    expect(row2).toHaveTextContent("1 h 35 min");
  });

  it("does not read the board for a role that cannot open it", () => {
    state.role = "manager"; // rag.view, not headcount.view
    renderPage();
    expect(screen.getByText(/Staffing is not shown/)).toBeInTheDocument();
    expect(state.calls.allocations).toBe(0);
    expect(state.calls.report).toBeGreaterThan(0);
    const shortcuts = screen.getByRole("navigation", { name: "Quick actions" });
    expect(within(shortcuts).queryByRole("link", { name: "Board" })).not.toBeInTheDocument();
    expect(within(shortcuts).getByRole("link", { name: "RAG Weekly" })).toHaveAttribute("href", "/dashboard/rag-weekly");
  });

  it("reads nothing it may not show", () => {
    state.role = "employee";
    renderPage();
    expect(state.calls).toEqual({ allocations: 0, overtime: 0, report: 0 });
    expect(screen.getByText(/Output against plan is not shown/)).toBeInTheDocument();
  });

  it("says a failed read failed, instead of drawing zeros", () => {
    state.allocError = new Error("network");
    renderPage();
    expect(within(screen.getByRole("region", { name: /Staffing/ })).getByRole("alert"))
      .toHaveTextContent(/not zero — they are missing/);
  });
});
