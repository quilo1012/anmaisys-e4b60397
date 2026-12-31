/**
 * TimeMoto backup (owner, 21/12/2026): clock in / clock out at the production kiosk only
 * when the office switches it on. Off, the kiosk is exactly as before.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

type Rpc = (fn: string, args?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc = vi.fn<Rpc>();
const settings = vi.hoisted(() => ({ clock: false, reads: 0 }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = {
    select: () => chain,
    eq: () => chain,
    abortSignal: () => chain,
    maybeSingle: async () => { settings.reads++; return { data: { clock_punches_enabled: settings.clock }, error: null }; },
  };
  return { supabase: { rpc: (fn: string, args?: unknown) => { const p = Promise.resolve(rpc(fn, args)); return Object.assign(p, { abortSignal: () => p }); }, from: () => chain } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "kiosk", signOut: vi.fn() }) }));
vi.mock("@/components/kiosk/KioskQrScanner", () => ({ KioskQrScanner: () => null }));

import BreakKioskPage from "./BreakKioskPage";

const who = { employee_id: "e1", full_name: "Abner Alex Silva", state: "off", since: null, allowance_min: 75, used_min: 0, breaks: 0 };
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

describe("Breaks · Production with the TimeMoto backup", () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockReset(); localStorage.clear(); settings.clock = false; settings.reads = 0; });
  afterEach(() => { vi.useRealTimers(); });

  it("switched off: unchanged, a pass starts the break and no clock button is ever shown", async () => {
    answer({ state: "off" });
    open();
    await act(async () => {});
    expect(screen.getByText("Once when you go on break. Again when you are back.")).toBeTruthy();
    expect(screen.queryByTestId("kiosk-timemoto-backup")).toBeNull();
    await pass("3870125");
    expect(kinds()).toEqual(["break_start"]);
    expect(screen.queryByRole("button", { name: /Clock in/ })).toBeNull();
  });

  it("switched on: someone arriving is asked, and Clock in clocks them in", async () => {
    settings.clock = true;
    answer({ state: "off" });
    open();
    await act(async () => {});
    expect(screen.getByTestId("kiosk-timemoto-backup")).toBeTruthy();
    expect(screen.getByText("Pass your FOB")).toBeTruthy();
    await pass("3870125");
    expect(kinds()).toEqual([]);
    expect(screen.getByRole("button", { name: /Start break/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Clock in/ }));
    await act(async () => {});
    expect(kinds()).toEqual(["clock_in"]);
    expect(screen.getByRole("status").textContent).toMatch(/Clocked in.*Abner Alex Silva.*Welcome to Applied Nutrition\. Have a great shift!/);
  });

  it("switched on: someone working chooses between a break and going home", async () => {
    settings.clock = true;
    answer({ state: "in", since: new Date(Date.now() - 3 * 3600_000).toISOString() });
    open();
    await pass("3870125");
    expect(screen.getByRole("button", { name: /Start break/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Clock out/ }));
    await act(async () => {});
    expect(kinds()).toEqual(["clock_out"]);
  });

  it("switched on: ending a break is still one pass", async () => {
    settings.clock = true;
    answer({ state: "break", since: new Date(Date.now() - 20 * 60_000).toISOString() });
    open();
    await pass("3870125");
    expect(kinds()).toEqual(["break_end"]);
  });

  it("reads the switch on every pass, so turning it off reaches the tablet at the next FOB", async () => {
    settings.clock = true;
    answer({ state: "in", since: new Date(Date.now() - 3600_000).toISOString() });
    open();
    await act(async () => {});
    settings.clock = false;
    const before = settings.reads;
    await pass("3870125");
    expect(settings.reads).toBeGreaterThan(before);
    expect(kinds()).toEqual(["break_start"]);
  });

  it("the choice screen greets the person, says where they stand, and says what each action means", async () => {
    settings.clock = true;
    answer({ state: "in", since: new Date(Date.now() - 3600_000).toISOString() });
    open();
    await act(async () => {});
    expect(screen.getByTestId("kiosk-actions-legend").textContent).toMatch(/Arriving.*Break.*Going home/);
    await pass("3870125");
    expect(screen.getByText("Hi, Abner")).toBeTruthy();
    expect(screen.getByTestId("kiosk-state").textContent).toBe("At work");
    expect(screen.getByRole("button", { name: /Start break\s*I'm going on break/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Clock out\s*I'm going home/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Not me" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Clock out/ }));
    await act(async () => {});
    expect(screen.getByRole("status").textContent).toMatch(/Clocked out.*Abner Alex Silva.*See you next time\./);
  });

  it("greets by first name even when the record has stray spaces", async () => {
    settings.clock = true;
    answer({ state: "off", full_name: "  Abner Alex Silva " } as never);
    open();
    await pass("3870125");
    expect(screen.getByText("Hi, Abner")).toBeTruthy();
  });

  it("an unknown FOB says nothing was recorded and offers to try again", async () => {
    rpc.mockImplementation(async (fn) => ({ data: fn === "kiosk_whois" ? null : false, error: null }));
    open();
    await pass("3870125");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/Not recorded/);
    expect(alert.textContent).toMatch(/3870125 is not a registered FOB or TimeMoto ID/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
