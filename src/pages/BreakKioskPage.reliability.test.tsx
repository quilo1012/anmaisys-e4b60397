/**
 * The kiosk when the network lets it down (audit 26/12/2026): H3 a reply lost on the way
 * back, M1 a call that never answers, H4 a switch that cannot be read, N6 the
 * shift-ended screen with the TimeMoto backup on.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

type Answer = { data: unknown; error: { message: string; code?: string } | null };
type Rpc = (fn: string, args?: unknown) => Promise<Answer> | "hang";
const rpc = vi.fn<Rpc>();
const settings = vi.hoisted(() => ({ clock: false as boolean, fail: false }));
vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  chain.select = () => chain; chain.eq = () => chain; chain.abortSignal = () => chain;
  chain.maybeSingle = async () => (settings.fail ? { data: null, error: { message: "TypeError: Failed to fetch" } } : { data: { clock_punches_enabled: settings.clock }, error: null });
  return {
    supabase: {
      from: () => chain,
      rpc: (fn: string, args?: unknown) => {
        const r = rpc(fn, args);
        // "hang": no answer until the kiosk's own time limit cancels the call.
        const answer = (signal?: AbortSignal): Promise<Answer> => r === "hang"
          ? new Promise((done) => signal?.addEventListener("abort", () => done({ data: null, error: { message: "signal is aborted without reason" } })))
          : Promise.resolve(r);
        return Object.assign(answer(), { abortSignal: (s: AbortSignal) => answer(s) });
      },
    },
  };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "kiosk", signOut: vi.fn() }) }));
vi.mock("@/components/kiosk/KioskQrScanner", () => ({ KioskQrScanner: () => null }));

import BreakKioskPage from "./BreakKioskPage";

const person = { employee_id: "e1", full_name: "Abner Alex Silva", allowance_min: 75, used_min: 0, breaks: 0 };
const calls = (fn: string) => rpc.mock.calls.filter((c) => c[0] === fn).length;
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => {}); };
/** Lets the three checks after a lost reply run (2 s apart). */
const checks = async () => { for (let i = 0; i < 3; i++) { await act(async () => { vi.advanceTimersByTime(2_100); }); await settle(); } };

async function pass(code = "3870125") {
  for (const ch of code) { fireEvent.keyDown(window, { key: ch }); vi.advanceTimersByTime(8); }
  fireEvent.keyDown(window, { key: "Enter" });
  await settle();
}
const open = (station = "breaks") => render(<MemoryRouter initialEntries={[`/kiosk/breaks?station=${station}`]}><BreakKioskPage /></MemoryRouter>);

/** The person is `before` until the punch, then whatever `afterwards` says. */
function scenario(before: string, punch: Answer | "hang", afterwards: () => Answer | Promise<Answer>) {
  let punched = false;
  rpc.mockImplementation((fn) => {
    if (fn === "kiosk_whois") return punched ? Promise.resolve(afterwards()) : Promise.resolve({ data: { ...person, state: before, since: null }, error: null });
    if (fn === "kiosk_punch") { punched = true; return punch === "hang" ? "hang" : Promise.resolve(punch); }
    return Promise.resolve({ data: null, error: null });
  });
}

describe("a punch whose answer never arrives (H3, M1)", () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockReset(); settings.clock = false; settings.fail = false; localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  it("reply lost but the break was saved: says Break started, and never punches twice", async () => {
    scenario("in", { data: null, error: { message: "TypeError: Failed to fetch" } },
      () => ({ data: { ...person, state: "break", since: new Date().toISOString() }, error: null }));
    open();
    await pass();
    await checks();
    expect(screen.getByText("Break started")).toBeTruthy();
    expect(calls("kiosk_punch")).toBe(1);
    expect(calls("kiosk_whois")).toBe(2); // the look-up, then one check: saved
  });

  it("reply lost and nothing changed: says it was not saved and to pass again", async () => {
    scenario("in", { data: null, error: { message: "Load failed" } },
      () => ({ data: { ...person, state: "in", since: null }, error: null }));
    open();
    await pass();
    await checks();
    expect(calls("kiosk_whois")).toBe(4); // "not saved" only after the third check
    expect(screen.getByRole("alert").textContent).toMatch(/Not saved: the connection dropped before it reached the server\. Pass your FOB again\./);
  });

  it("reply lost and the check fails too: says it could not confirm, and not to pass again", async () => {
    scenario("in", { data: null, error: { message: "TypeError: Failed to fetch" } },
      () => ({ data: null, error: { message: "TypeError: Failed to fetch" } }));
    open();
    await pass();
    expect(screen.getByRole("status").textContent).toMatch(/Checking whether it was saved/);
    await checks();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/Not confirmed/);
    expect(alert.textContent).toMatch(/Don't pass your FOB again: ask your supervisor to check Clock & breaks\./);
    expect(calls("kiosk_whois")).toBe(4); // the look-up, then three checks
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Back to start" })).toBeTruthy();
  });

  it("a save that never answers is cancelled after 10 seconds and then checked", async () => {
    scenario("in", "hang", () => ({ data: { ...person, state: "break", since: new Date().toISOString() }, error: null }));
    open();
    await pass();
    expect(screen.getByRole("status").textContent).toMatch(/Saving…/);
    await act(async () => { vi.advanceTimersByTime(10_000); }); await settle();
    await checks();
    expect(screen.getByText("Break started")).toBeTruthy();
  });

  it("a refusal from the database is shown at once, with no check", async () => {
    scenario("in", { data: null, error: { code: "P0001", message: "Already on a break" } }, () => ({ data: null, error: null }));
    open();
    await pass();
    expect(screen.getByRole("alert").textContent).toMatch(/You're already on a break\. Pass your FOB again when you're back to end it\./);
    expect(calls("kiosk_whois")).toBe(1);
  });

  it("a look-up that never answers says so after 10 seconds, and nothing is punched", async () => {
    rpc.mockImplementation((fn) => (fn === "kiosk_whois" ? "hang" : Promise.resolve({ data: null, error: null })));
    open();
    await pass();
    expect(screen.getByRole("status").textContent).toMatch(/Checking your FOB…/);
    await act(async () => { vi.advanceTimersByTime(10_000); }); await settle();
    expect(screen.getByRole("alert").textContent).toMatch(/The server didn't answer in time\. Nothing was recorded\. Try again\./);
    expect(calls("kiosk_punch")).toBe(0);
  });
});

describe("the TimeMoto backup switch when it cannot be read (H4)", () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockReset(); settings.clock = true; settings.fail = false; localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  it("keeps the last value read: someone at work is still asked, not sent on a break", async () => {
    scenario("in", { data: { punched_at: new Date().toISOString(), allowance_min: 75, used_min: 0 }, error: null }, () => ({ data: null, error: null }));
    open();
    await settle();
    settings.fail = true;
    await pass();
    expect(calls("kiosk_punch")).toBe(0);
    expect(screen.getByRole("button", { name: /Clock out/ })).toBeTruthy();
  });

  it("never read at all: asks rather than starting a break", async () => {
    settings.fail = true;
    scenario("in", { data: { punched_at: new Date().toISOString(), allowance_min: 75, used_min: 0 }, error: null }, () => ({ data: null, error: null }));
    open();
    await pass();
    expect(calls("kiosk_punch")).toBe(0);
    expect(screen.getByRole("button", { name: /Start break/ })).toBeTruthy();
  });
});

describe("shift ended, with the TimeMoto backup on (N6)", () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockReset(); settings.clock = true; settings.fail = false; localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  it("someone clocked in here is offered Clock out here, not TimeMoto", async () => {
    rpc.mockImplementation((fn) => {
      if (fn === "kiosk_whois") return Promise.resolve({ data: { ...person, state: "in", since: null }, error: null });
      if (fn === "kiosk_shift_check") return Promise.resolve({ data: { shift_end: "2026-12-27T18:00:00+00:00", after_end: true }, error: null });
      if (fn === "kiosk_punch") return Promise.resolve({ data: { punched_at: new Date().toISOString(), allowance_min: 75, used_min: 0 }, error: null });
      return Promise.resolve({ data: null, error: null });
    });
    open("break_start");
    await pass();
    const ended = screen.getByTestId("kiosk-shift-ended");
    expect(ended.textContent).toMatch(/Going home\? Clock out here\./);
    expect(ended.textContent).not.toMatch(/TimeMoto/);
    fireEvent.click(screen.getByRole("button", { name: "Clock out" }));
    await settle();
    expect(rpc.mock.calls.filter((c) => c[0] === "kiosk_punch").map((c) => (c[1] as { p_kind: string }).p_kind)).toEqual(["clock_out"]);
  });
});

describe("a save that lands late (H3)", () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockReset(); settings.clock = false; settings.fail = false; localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  it("unchanged at the first check but saved by the second: says Break started, not pass again", async () => {
    let looks = 0;
    scenario("in", { data: null, error: { message: "TypeError: Failed to fetch" } }, () => {
      looks += 1;
      return { data: { ...person, state: looks >= 2 ? "break" : "in", since: new Date().toISOString() }, error: null };
    });
    open();
    await pass();
    await checks();
    expect(screen.getByText("Break started")).toBeTruthy();
    expect(screen.queryByText(/Pass your FOB again/)).toBeNull();
  });
});
