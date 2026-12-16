/**
 * The Production dashboard: production only — output against plan per line and per
 * day, lost time and quality — and no staffing or overtime (owner's decision, 16/12/2026).
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const state = vi.hoisted(() => ({
  role: "admin" as string,
  error: null as Error | null,
  calls: 0,
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: state.role, user: { id: "u" } }) }));
vi.mock("@/hooks/useReportSummary", () => ({
  useReportSummary: () => {
    state.calls += 1;
    return {
      data: {
        production: {
          plan: 1000, actual: 900, efficiencyPct: 90, days: 5,
          byLine: [
            { line: "Line 1", plan: 600, actual: 600, downtimeMin: 0 },
            { line: "Line 2", plan: 400, actual: 300, downtimeMin: 95 },
          ],
          byDay: [{ date: "2026-12-14", plan: 500, actual: 450 }, { date: "2026-12-15", plan: 500, actual: 450 }],
        },
        downtime: { minutes: 95, stops: 3, worstLine: "Line 2", worstMinutes: 95 },
        maintenance: { raised: 0, closed: 0, avgResponseMin: null, avgRepairMin: null },
        quality: { total: 2, open: 1, critical: 0 },
      },
      isLoading: false, error: state.error, refetch: vi.fn(),
    };
  },
}));

import ProductionDashboardPage from "@/pages/dashboard/ProductionDashboardPage";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><ProductionDashboardPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => { state.role = "admin"; state.error = null; state.calls = 0; });

describe("Production dashboard", () => {
  it("opens on made against plan for the period", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: /Made 900 units of 1,000 planned/ })).toBeInTheDocument();
    const hero = screen.getByRole("region", { name: /Made 900 units/ });
    expect(within(hero).getByText("90%")).toBeInTheDocument();
    expect(hero).toHaveTextContent("100 short of plan");
  });

  it("draws every line against its plan with the time it lost", () => {
    renderPage();
    const lines = screen.getByRole("region", { name: "Lines against plan" });
    const row2 = within(lines).getByRole("row", { name: /Line 2/ });
    expect(row2).toHaveTextContent("300");
    expect(row2).toHaveTextContent("75%");
    expect(row2).toHaveTextContent("1 h 35 min");
    expect(within(lines).getByRole("row", { name: /Line 1/ })).toHaveTextContent("100%");
  });

  it("shows lost time and quality, and the days", () => {
    renderPage();
    expect(screen.getByRole("link", { name: /Downtime 1 h 35 min 3 stops/ })).toHaveAttribute("href", "/dashboard/downtime");
    expect(screen.getByText("1 open")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Units made against plan per day" }).children).toHaveLength(2);
  });

  it("carries no staffing or overtime", () => {
    renderPage();
    expect(screen.queryByText(/Staffing/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Overtime/)).not.toBeInTheDocument();
    expect(screen.queryByText(/due in are working/)).not.toBeInTheDocument();
    const go = screen.getByRole("region", { name: "Go to" });
    expect(within(go).queryByRole("link", { name: "Board" })).not.toBeInTheDocument();
    expect(within(go).getByRole("link", { name: "RAG Weekly" })).toHaveAttribute("href", "/dashboard/rag-weekly");
  });

  it("reads nothing for a role that may not see output", () => {
    state.role = "operator";
    renderPage();
    expect(state.calls).toBe(0);
    expect(screen.getByText(/Output against plan is not shown/)).toBeInTheDocument();
  });

  it("says a failed read failed, instead of drawing zeros", () => {
    state.error = new Error("boom");
    renderPage();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/Made 900/)).not.toBeInTheDocument();
  });
});
