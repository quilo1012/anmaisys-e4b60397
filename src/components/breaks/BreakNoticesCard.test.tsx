import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const db = vi.hoisted(() => ({ updates: [] as Record<string, unknown>[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ update: (v: Record<string, unknown>) => ({ eq: async () => { db.updates.push(v); return { error: null }; } }) }) },
}));
import { BreakNoticesCard } from "./BreakNoticesCard";

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe("break messages to employees (BLOCO 206)", () => {
  beforeEach(() => { db.updates = []; });
  it("is not shown before the block is applied", () => {
    wrap(<BreakNoticesCard canManage />);
    expect(screen.queryByTestId("break-notices-card")).toBeNull();
  });
  it("switching it on writes only the switch", async () => {
    wrap(<BreakNoticesCard on={false} shifts={["Weekend"]} canManage />);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(db.updates).toHaveLength(1));
    expect(Object.keys(db.updates[0]).sort()).toEqual(["break_notices_enabled", "updated_at"]);
    expect(db.updates[0].break_notices_enabled).toBe(true);
  });
  it("adding a shift writes only the shifts", async () => {
    wrap(<BreakNoticesCard on={false} shifts={["Weekend"]} canManage />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Day shift" }));
    await waitFor(() => expect(db.updates[0]?.break_notice_shifts).toEqual(["Day", "Weekend"]));
    expect(db.updates[0]).not.toHaveProperty("break_notices_enabled");
  });
});
