/** Hours tab (owner, 21/12/2026): hours from the kiosk clock, the board against it, forgotten clock outs. */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const db = vi.hoisted(() => ({ punches: [] as unknown[], board: [] as unknown[], boardError: null as null | { message: string }, writes: 0 }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const c: Record<string, unknown> = {};
    for (const m of ["select", "gte", "lt", "order", "eq"]) c[m] = () => c;
    for (const m of ["insert", "update", "delete", "upsert"]) c[m] = () => { db.writes++; return c; };
    c.limit = async () => ({ data: table === "time_punches" ? db.punches : [], error: null });
    c.then = (ok: (v: unknown) => unknown) => Promise.resolve(table === "daily_allocations" ? { data: db.board, error: db.boardError } : { data: [], error: null }).then(ok);
    return c;
  };
  return { supabase: { from: chain } };
});
vi.mock("xlsx", () => ({ utils: { json_to_sheet: () => ({}), book_new: () => ({}), book_append_sheet: () => {} }, writeFile: vi.fn() }));

import { ClockHoursTab } from "./ClockHoursTab";

const NOW = new Date("2026-12-21T19:00:00Z");
const people = [
  { id: "ana", full_name: "Ana Costa", department: "Production", shift_hours: 12 },
  { id: "abner", full_name: "Abner Alex Silva", department: "Office", shift_hours: 8 },
  { id: "bia", full_name: "Bia Lopes", department: "Production", shift_hours: 12 },
  { id: "caio", full_name: "Caio Reis", department: "Production", shift_hours: 12 },
];
const punch = (id: string, employee_id: string, kind: string, punched_at: string, source = "kiosk") => ({ id, employee_id, kind, punched_at, source });

function renderTab(canManage = true) {
  const onCorrect = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ClockHoursTab people={people} canManage={canManage} clockOn now={NOW} onCorrect={onCorrect} />
    </QueryClientProvider>,
  );
  return onCorrect;
}

describe("Hours tab", () => {
  beforeEach(() => {
    db.writes = 0; db.boardError = null;
    db.punches = [
      punch("1", "ana", "clock_in", "2026-12-21T06:00:00Z"),
      punch("2", "ana", "break_start", "2026-12-21T10:00:00Z"),
      punch("3", "ana", "break_end", "2026-12-21T10:30:00Z"),
      punch("4", "ana", "clock_out", "2026-12-21T18:00:00Z"),
      punch("5", "abner", "clock_in", "2026-12-21T07:00:00Z"),
    ];
    db.board = [
      { employee_id: "ana", shift: "Day", status: "assigned" },
      { employee_id: "bia", shift: "Day", status: "overtime" },
      { employee_id: "caio", shift: "Day", status: "sick" },
    ];
  });

  it("lists hours per person, with the total", async () => {
    renderTab();
    const table = await screen.findByTestId("clock-hours-table");
    const ana = within(table).getByText("Ana Costa").closest("tr")!;
    expect(ana.textContent).toMatch(/06:00.*18:00.*1 · 30 min.*11h30.*Clocked out/);
    const abner = within(table).getByText("Abner Alex Silva").closest("tr")!;
    expect(abner.textContent).toMatch(/07:00.*—.*Forgot to clock out/);
    // Only clocked-out shifts are counted: Abner's open shift is not in the total.
    expect(table.querySelector("tfoot")!.textContent).toMatch(/2 people.*1 not clocked out yet.*11h30/);
  });

  it("flags who forgot to clock out, and opens the correction preset to Clock out", async () => {
    const onCorrect = renderTab();
    const card = await screen.findByTestId("clock-forgotten");
    expect(card.textContent).toMatch(/Abner Alex Silva.*Clocked in at 07:00.*Shift of 8 h/);
    expect(card.textContent).not.toMatch(/Ana Costa/);
    fireEvent.click(within(card).getByRole("button", { name: /Clock out/ }));
    expect(onCorrect).toHaveBeenCalledWith("abner", "clock_out");
  });

  it("someone who cannot manage breaks sees the list but no Clock out button", async () => {
    renderTab(false);
    const card = await screen.findByTestId("clock-forgotten");
    expect(within(card).queryByRole("button", { name: /Clock out/ })).toBeNull();
  });

  it("shows the board against the clock, leaving sick out, and writes nothing", async () => {
    renderTab();
    const vs = await screen.findByTestId("clock-vs-board");
    const [notIn, notOnBoard] = within(vs).getAllByRole("list");
    expect(notIn.textContent).toMatch(/Bia Lopes.*Overtime/);
    expect(notIn.textContent).not.toMatch(/Caio Reis|Ana Costa/);
    expect(notOnBoard.textContent).toMatch(/Abner Alex Silva/);
    expect(db.writes).toBe(0);
  });

  it("says so when the board cannot be read, and still shows the hours", async () => {
    db.boardError = { message: "permission denied" };
    renderTab();
    expect(await screen.findByTestId("clock-hours-table")).toBeTruthy();
    expect(screen.getAllByText("The board is not available to this login.")).toHaveLength(2);
  });

  it("a day with no clock in says TimeMoto is the clock, and export is off", async () => {
    db.punches = [punch("1", "ana", "break_start", "2026-12-21T10:00:00Z"), punch("2", "ana", "break_end", "2026-12-21T10:15:00Z")];
    renderTab();
    expect(await screen.findByText("Nobody clocked in at the kiosk on this day")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Export to Excel/ })).toBeDisabled();
  });

  it("someone still inside their shift shows the time so far, not counted", async () => {
    db.punches = [punch("5", "abner", "clock_in", "2026-12-21T13:00:00Z")];
    renderTab();
    const row = (await screen.findByText("Abner Alex Silva", { selector: "p" })).closest("tr")!;
    expect(row.textContent).toMatch(/6h00 so far.*At work/);
    expect(screen.getByTestId("clock-hours-table").querySelector("tfoot")!.textContent).toMatch(/0h00/);
  });

  it("exports the day to Excel", async () => {
    const XLSX = await import("xlsx");
    renderTab();
    await screen.findByTestId("clock-hours-table");
    fireEvent.click(screen.getByRole("button", { name: /Export to Excel/ }));
    expect(XLSX.writeFile).toHaveBeenCalledWith(expect.anything(), "kiosk-hours-2026-12-21.xlsx");
  });
});
