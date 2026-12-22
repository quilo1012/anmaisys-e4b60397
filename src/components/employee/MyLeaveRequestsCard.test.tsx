/**
 * Home → My leave (BLOCO 194): the employee sees their requests, asks for new leave on
 * their own rota, and withdraws one still waiting.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u-1" } }) }));
const db = vi.hoisted(() => ({ calls: [] as [string, Record<string, unknown> | undefined][], rows: [] as unknown[], missing: false }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async (name: string, args?: Record<string, unknown>) => {
      db.calls.push([name, args]);
      if (name === "my_leave_requests") {
        return db.missing ? { data: null, error: { code: "PGRST202", message: "missing" } } : { data: db.rows, error: null };
      }
      return { data: null, error: null };
    },
  },
}));

import { MyLeaveRequestsCard } from "./MyLeaveRequestsCard";

const renderCard = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MyLeaveRequestsCard today="2026-12-21" patternDays={[1, 2, 3, 4]} remaining={10} />
  </QueryClientProvider>,
);

beforeEach(() => { db.calls = []; db.rows = []; db.missing = false; });

describe("My leave", () => {
  it("lists a waiting request and withdraws it", async () => {
    db.rows = [{ id: "r1", kind: "holiday", start_date: "2027-01-11", end_date: "2027-01-14", working_days: 4, note: null, status: "pending", created_at: "", decided_at: null }];
    renderCard();
    expect(await screen.findByText("Waiting for a decision")).toBeInTheDocument();
    expect(screen.getByText(/Holiday, 4 working days/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Withdraw the request/ }));
    await waitFor(() => expect(db.calls).toContainEqual(["cancel_my_leave", { p_id: "r1" }]));
  });

  it("asks for leave on the person's own rota", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: /Ask for leave/ }));
    fireEvent.change(screen.getByLabelText("First day"), { target: { value: "2027-01-11" } });
    fireEvent.change(screen.getByLabelText("Last day"), { target: { value: "2027-01-17" } });
    expect(screen.getByText("4 working days")).toBeInTheDocument();
    expect(screen.getByText(/6 left after this/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Send request/ }));
    await waitFor(() => expect(db.calls).toContainEqual(["request_my_leave", {
      p_kind: "holiday", p_start: "2027-01-11", p_end: "2027-01-17", p_working_days: 4, p_note: null,
    }]));
  });

  it("warns about short notice without refusing", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: /Ask for leave/ }));
    fireEvent.change(screen.getByLabelText("First day"), { target: { value: "2026-12-28" } });
    expect(screen.getByText(/14 days' notice/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Send request/ })).not.toBeDisabled();
  });

  it("shows nothing before BLOCO 194 is pasted", async () => {
    db.missing = true;
    const { container } = renderCard();
    await waitFor(() => expect(db.calls.length).toBeGreaterThan(0));
    await waitFor(() => expect(container.querySelector("[data-testid='home-my-leave']")).toBeNull());
  });
});
