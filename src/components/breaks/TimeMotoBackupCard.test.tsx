/** The TimeMoto backup switch on Clock & Breaks (owner, 21/12/2026). */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const db = vi.hoisted(() => ({ updates: [] as { table: string; values: Record<string, unknown>; where: [string, unknown] }[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => ({
        eq: async (col: string, v: unknown) => { db.updates.push({ table, values, where: [col, v] }); return { error: null }; },
      }),
    }),
  },
}));

import { ProductionClockCard, TimeMotoBackupBanner, TimeMotoBackupCard, shiftsAfter } from "./TimeMotoBackupCard";

const wrap = (ui: React.ReactElement) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

describe("TimeMoto backup", () => {
  beforeEach(() => { db.updates = []; });

  it("is off unless switched on, and switching it on writes clock_punches_enabled only", async () => {
    wrap(<TimeMotoBackupCard on={false} canManage />);
    const sw = screen.getByRole("switch", { name: /Clock in and clock out at the kiosk/ });
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(/TimeMoto is the clock/)).toBeInTheDocument();
    fireEvent.click(sw);
    await waitFor(() => expect(db.updates).toHaveLength(1));
    expect(db.updates[0].table).toBe("punch_settings");
    expect(db.updates[0].where).toEqual(["id", true]);
    expect(db.updates[0].values.clock_punches_enabled).toBe(true);
    expect(Object.keys(db.updates[0].values).sort()).toEqual(["clock_punches_enabled", "updated_at"]);
  });

  it("switching it off writes false", async () => {
    wrap(<TimeMotoBackupCard on canManage />);
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(db.updates[0]?.values.clock_punches_enabled).toBe(false));
  });

  it("cannot be changed by someone who does not manage breaks", () => {
    wrap(<TimeMotoBackupCard on={false} canManage={false} />);
    expect(screen.getByRole("switch")).toBeDisabled();
  });

  it("the banner shows only while it is on", () => {
    const { rerender } = render(<TimeMotoBackupBanner on={false} />);
    expect(screen.queryByTestId("timemoto-backup-banner")).toBeNull();
    rerender(<TimeMotoBackupBanner on />);
    expect(screen.getByTestId("timemoto-backup-banner")).toHaveTextContent(/TimeMoto backup is on/);
  });
});

describe("which Production shifts clock at the kiosk (BLOCO 204)", () => {
  beforeEach(() => { db.updates = []; });

  it("unticking a shift saves the others, without touching the switch", async () => {
    wrap(<ProductionClockCard on={false} shifts={["Day", "Weekend"]} canManage />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Day shift" }));
    await waitFor(() => expect(db.updates).toHaveLength(1));
    expect(db.updates[0].values.production_clock_shifts).toEqual(["Weekend"]);
    expect(Object.keys(db.updates[0].values).sort()).toEqual(["production_clock_shifts", "updated_at"]);
  });

  it("names the chosen shift, and the last one cannot be unticked", () => {
    wrap(<ProductionClockCard on shifts={["Weekend"]} canManage />);
    expect(screen.getByText(/On: Production Weekend uses the kiosk/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Weekend shift" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Day shift" })).not.toBeChecked();
  });

  it("offers no choice before the block is applied", () => {
    wrap(<ProductionClockCard on canManage />);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("stores every shift as null", () => {
    expect(shiftsAfter(null, "Day", false)).toEqual(["Night", "Weekend"]);
    expect(shiftsAfter(["Night", "Weekend"], "Day", true)).toBeNull();
  });
});
