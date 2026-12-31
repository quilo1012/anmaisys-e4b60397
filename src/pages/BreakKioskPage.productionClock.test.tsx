/**
 * Production clocks at the kiosk (BLOCO 203, owner 31/12/2026): with the TimeMoto backup
 * off, a Production person (the server says `clock_here`) is offered clock in / clock out,
 * and everybody else still gets a break in one pass.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

type Rpc = (fn: string, args?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc = vi.fn<Rpc>();
const settings = vi.hoisted(() => ({ clock: false, production: true as boolean | undefined, reads: 0 }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = {
    select: () => chain,
    eq: () => chain,
    abortSignal: () => chain,
    maybeSingle: async () => { settings.reads++; return { data: { clock_punches_enabled: settings.clock, ...(settings.production === undefined ? {} : { production_clock_at_kiosk: settings.production }) }, error: null }; },
  };
  return { supabase: { rpc: (fn: string, args?: unknown) => { const p = Promise.resolve(rpc(fn, args)); return Object.assign(p, { abortSignal: () => p }); }, from: () => chain } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "kiosk", signOut: vi.fn() }) }));
vi.mock("@/components/kiosk/KioskQrScanner", () => ({ KioskQrScanner: () => null }));

import BreakKioskPage from "./BreakKioskPage";

const who: Record<string, unknown> = { employee_id: "e1", full_name: "Abner Alex Silva", state: "off", since: null, allowance_min: 75, used_min: 0, breaks: 0 };
const kinds = () => rpc.mock.calls.filter((c) => c[0] === "kiosk_punch").map((c) => (c[1] as { p_kind: string }).p_kind);

async function pass(code: string) {
  for (const ch of code) { fireEvent.keyDown(window, { key: ch }); vi.advanceTimersByTime(8); }
  fireEvent.keyDown(window, { key: "Enter" });
  for (let i = 0; i < 4; i++) await act(async () => {});
}

function answer(state: Partial<typeof who>) {
  rpc.mockImplementation(async (fn) => {
    if (fn === "kiosk_whois") return { data: { ...who, ...state }, error: null };
    if (fn === "kiosk_punch") return { data: { punched_at: new Date().toISOString(), allowance_min: 75, used_min: 0, breaks: 0 }, error: null };
    return { data: false, error: null };
  });
}

const open = () => render(<MemoryRouter initialEntries={["/kiosk/breaks?station=breaks"]}><BreakKioskPage /></MemoryRouter>);

describe("Breaks · Production clocks at the kiosk (BLOCO 203)", () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockReset(); localStorage.clear(); settings.clock = false; settings.production = true; settings.reads = 0; });
  afterEach(() => { vi.useRealTimers(); });

  it("backup off: a Production person arriving is asked, and Clock in clocks them in", async () => {
    answer({ state: "off", clock_here: true });
    open();
    await act(async () => {});
    expect(screen.queryByTestId("kiosk-timemoto-backup")).toBeNull();
    expect(screen.getByText("Production: clock in")).toBeTruthy();
    await pass("3870125");
    expect(kinds()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /Clock in/ }));
    await act(async () => {});
    expect(kinds()).toEqual(["clock_in"]);
  });

  it("backup off: someone outside Production still starts a break in one pass", async () => {
    answer({ state: "off", clock_here: false });
    open();
    await pass("3870125");
    expect(kinds()).toEqual(["break_start"]);
    expect(screen.queryByRole("button", { name: /Clock in/ })).toBeNull();
  });

  it("a Production person working can clock out; ending a break is still one pass", async () => {
    answer({ state: "in", since: new Date(Date.now() - 3 * 3600_000).toISOString(), clock_here: true });
    open();
    await pass("3870125");
    expect(screen.getByRole("button", { name: /Clock out/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Start break/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Clock in/ })).toBeNull();
  });

  it("before BLOCO 203 (no clock_here, no setting) the kiosk is exactly as before", async () => {
    settings.production = undefined;
    answer({ state: "off" });
    open();
    await act(async () => {});
    expect(screen.getByText("Once when you go on break. Again when you are back.")).toBeTruthy();
    await pass("3870125");
    expect(kinds()).toEqual(["break_start"]);
  });
});
