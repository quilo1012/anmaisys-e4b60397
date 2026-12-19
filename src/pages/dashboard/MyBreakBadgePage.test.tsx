/**
 * My Break Badge (BLOCO 177): draws the signed-in employee's own code, asks only for
 * their own FOB row, and draws nothing that is not a 10-digit code.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/DashboardLayout", () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/sharedTabletSession", () => ({ isSharedTabletSession: () => false }));
vi.mock("@/lib/brandedQr", async (orig) => ({
  ...(await orig<typeof import("@/lib/brandedQr")>()),
  imageAsDataUrl: async () => null,
}));

const me = vi.hoisted(() => ({ state: vi.fn() }));
vi.mock("@/hooks/useOvertimeRequests", () => ({ useMyEmployee: me.state }));

const db = vi.hoisted(() => ({ row: null as { fob_number: string } | null, filters: [] as [string, unknown][] }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = {
    select: () => chain,
    eq: (col: string, v: unknown) => { db.filters.push([col, v]); return chain; },
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: db.row, error: null }),
  };
  return { supabase: { from: (t: string) => { db.filters.push(["table", t]); return chain; } } };
});

import MyBreakBadgePage from "@/pages/dashboard/MyBreakBadgePage";

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter><MyBreakBadgePage /></MemoryRouter></QueryClientProvider>);
}

const person = { data: { id: "emp-1", full_name: "Operator Demo", department: null, shift_group: null }, isPending: false, isError: false, refetch: vi.fn() };

describe("My Break Badge", () => {
  beforeEach(() => { me.state.mockReset(); db.row = null; db.filters = []; });

  it("asks for the signed-in employee's own active FOB and draws the badge", async () => {
    me.state.mockReturnValue(person);
    db.row = { fob_number: "2905548547" };
    renderPage();
    await waitFor(() => expect(screen.getByTestId("my-break-badge").querySelector("svg")).not.toBeNull());
    expect(db.filters).toContainEqual(["table", "employee_fobs"]);
    expect(db.filters).toContainEqual(["employee_id", "emp-1"]);
    expect(db.filters).toContainEqual(["active", true]);
    const texts = Array.from(screen.getByTestId("my-break-badge").querySelectorAll("text"), (t) => t.textContent);
    expect(texts).toContain("2905548547");
    expect(texts).toContain("Operator Demo");
    expect(screen.getByRole("button", { name: /Download Badge/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Download QR code/i })).toBeEnabled();
    // No wallet is set up for this project, so no wallet button.
    expect(screen.queryByText(/wallet/i)).toBeNull();
  });

  it("does not draw a code that is not ten digits", async () => {
    me.state.mockReturnValue(person);
    db.row = { fob_number: "12345" };
    renderPage();
    expect(await screen.findByTestId("badge-bad-code")).toBeInTheDocument();
    expect(screen.queryByTestId("my-break-badge")).toBeNull();
  });

  it("says so when there is no code yet", async () => {
    me.state.mockReturnValue(person);
    renderPage();
    expect(await screen.findByTestId("badge-no-code")).toBeInTheDocument();
  });

  it("does not look anything up for a login with no employee record", () => {
    me.state.mockReturnValue({ data: null, isPending: false, isError: false, refetch: vi.fn() });
    renderPage();
    expect(screen.getByTestId("badge-no-record")).toBeInTheDocument();
    expect(db.filters).toEqual([]);
  });
});
