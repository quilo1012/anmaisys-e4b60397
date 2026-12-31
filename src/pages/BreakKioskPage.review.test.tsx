import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

type Rpc = (fn: string, args?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc = vi.fn<Rpc>();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (fn: string, args?: unknown) => { const p = Promise.resolve(rpc(fn, args)); return Object.assign(p, { abortSignal: () => p }); },
  // The TimeMoto backup is off, as it is by default.
  from: () => { const c: Record<string, unknown> = {}; c.select = () => c; c.eq = () => c; c.abortSignal = () => c; c.maybeSingle = async () => ({ data: { clock_punches_enabled: false }, error: null }); return c; } } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "kiosk", signOut: vi.fn() }) }));
vi.mock("@/components/kiosk/KioskQrScanner", () => ({ KioskQrScanner: () => null }));

import { setServerUp } from "@/lib/serverUp";
import BreakKioskPage from "./BreakKioskPage";

const who = { employee_id: "e1", full_name: "Gustavo Braz", state: "in", since: null, allowance_min: 75, used_min: 0 };
const calls = (fn: string) => rpc.mock.calls.filter((c) => c[0] === fn).length;

async function pass(code: string) {
  for (const ch of code) { fireEvent.keyDown(window, { key: ch }); vi.advanceTimersByTime(8); }
  fireEvent.keyDown(window, { key: "Enter" });
  await act(async () => {});
  await act(async () => {});
}

describe("the kiosk after the review (19/12/2026)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    rpc.mockReset();
    localStorage.clear();
  });
  afterEach(() => { vi.useRealTimers(); });

  const open = (station = "break_start") =>
    render(<MemoryRouter initialEntries={[`/kiosk/breaks?station=${station}`]}><BreakKioskPage /></MemoryRouter>);

  it("the same FOB passed again straight after a punch is ignored, not turned into 'Already on a break'", async () => {
    rpc.mockImplementation(async (fn) => {
      if (fn === "kiosk_whois") return { data: who, error: null };
      if (fn === "kiosk_punch") return { data: { punched_at: new Date().toISOString(), allowance_min: 75, used_min: 0 }, error: null };
      return { data: false, error: null };
    });
    open();
    await pass("3870125");
    expect(calls("kiosk_punch")).toBe(1);
    expect(screen.getByText("Break started")).toBeTruthy();
    vi.advanceTimersByTime(1500);
    await pass("0003870125"); // the same FOB, read with leading zeros
    expect(calls("kiosk_whois")).toBe(1);
    expect(calls("kiosk_punch")).toBe(1);
    expect(screen.getByText("Break started")).toBeTruthy();
  });

  it("a dropped connection reads as one, not as 'Failed to fetch'", async () => {
    rpc.mockImplementation(async (fn) => fn === "kiosk_whois" ? { data: null, error: { message: "TypeError: Failed to fetch" } } : { data: false, error: null });
    open();
    await pass("3870125");
    expect(screen.getByRole("alert").textContent).toContain("No connection. Check the tablet's wifi");
  });

  it("a refusal stays long enough to read, then clears for the next person", async () => {
    rpc.mockImplementation(async (fn) => ({ data: fn === "kiosk_whois" ? null : false, error: null }));
    open();
    await pass("3870125");
    await act(async () => { vi.advanceTimersByTime(11_000); });
    expect(screen.getByText("Not recorded")).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(1_500); });
    expect(screen.queryByText("Not recorded")).toBeNull();
  });

  it("takes the next FOB while the last person's confirmation is still up", async () => {
    rpc.mockImplementation(async (fn) => {
      if (fn === "kiosk_whois") return { data: who, error: null };
      if (fn === "kiosk_punch") return { data: { punched_at: new Date().toISOString(), allowance_min: 75, used_min: 0 }, error: null };
      return { data: false, error: null };
    });
    open();
    await pass("3870125");
    await pass("4110022");
    expect(calls("kiosk_punch")).toBe(2);
  });

  it("says so when the tablet has wifi but the server does not answer", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    open();
    await act(async () => { setServerUp(false); });
    expect(screen.getByRole("alert").textContent).toContain("No connection");
    await act(async () => { setServerUp(true); });
    expect(screen.getByText("Online")).toBeTruthy();
  });

  it("says so on the start screen when the tablet is offline", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    open();
    expect(screen.getByText("Online")).toBeTruthy();
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    expect(screen.getByText(/Passes are not recorded until the tablet is connected again/)).toBeTruthy();
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(screen.getByText("Online")).toBeTruthy();
  });
});

describe("Breaks · Production: one tablet starts and ends (19/12/2026)", () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockReset(); localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });
  const open = () => render(<MemoryRouter initialEntries={["/kiosk/breaks?station=breaks"]}><BreakKioskPage /></MemoryRouter>);
  const kinds = () => rpc.mock.calls.filter((c) => c[0] === "kiosk_punch").map((c) => (c[1] as { p_kind: string }).p_kind);

  it("the header does not name the station", () => {
    rpc.mockResolvedValue({ data: false, error: null });
    open();
    expect(screen.queryByText("Breaks · Production")).toBeNull();
  });

  it("someone working: the pass starts the break", async () => {
    rpc.mockImplementation(async (fn) => {
      if (fn === "kiosk_whois") return { data: { ...who, state: "in" }, error: null };
      if (fn === "kiosk_punch") return { data: { punched_at: new Date().toISOString(), allowance_min: 75, used_min: 0, breaks: 1 }, error: null };
      return { data: false, error: null };
    });
    open();
    expect(screen.getByText("Once when you go on break. Again when you are back.")).toBeTruthy();
    await pass("3870125");
    expect(kinds()).toEqual(["break_start"]);
    expect(screen.getByText("Break started")).toBeTruthy();
  });

  it("someone on a break: the pass ends it", async () => {
    rpc.mockImplementation(async (fn) => {
      if (fn === "kiosk_whois") return { data: { ...who, state: "break", since: new Date(Date.now() - 20 * 60_000).toISOString(), used_min: 20, breaks: 1 }, error: null };
      if (fn === "kiosk_punch") return { data: { punched_at: new Date().toISOString(), allowance_min: 75, used_min: 20, breaks: 1 }, error: null };
      return { data: false, error: null };
    });
    open();
    await pass("3870125");
    expect(kinds()).toEqual(["break_end"]);
    expect(screen.getByRole("status").textContent).toMatch(/Break ended.*Gustavo Braz.*Welcome back!.*Break used/);
  });

  it("a pass a minute after the start does not end the break", async () => {
    rpc.mockImplementation(async (fn) => {
      if (fn === "kiosk_whois") return { data: { ...who, state: "break", since: new Date(Date.now() - 60_000).toISOString(), used_min: 1, breaks: 1 }, error: null };
      return { data: false, error: null };
    });
    open();
    await pass("3870125");
    expect(kinds()).toEqual([]);
    expect(screen.getByRole("alert").textContent).toContain("Pass again after 2 minutes");
  });
});

describe("one screen for everybody (19/12/2026)", () => {
  beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: false, error: null }); localStorage.clear(); });
  it("a kiosk login with no station opens Breaks · Production", () => {
    render(<MemoryRouter initialEntries={["/kiosk/breaks"]}><BreakKioskPage /></MemoryRouter>);
    expect(screen.getByText("Once when you go on break. Again when you are back.")).toBeTruthy();
  });
});
