/**
 * BLOCO 202, 22/12/2026: Ivan's shift ended at 18:00, he passed his FOB at 18:36 on his
 * way home, and the kiosk started a break. After the shift the kiosk asks first — and
 * still never stands between somebody and a break.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

type Answer = { data: unknown; error: { message: string } | null };
const rpc = vi.fn<(fn: string, args?: unknown) => Promise<Answer>>();
const settings = vi.hoisted(() => ({ clock: false }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = { select: () => chain, eq: () => chain, abortSignal: () => chain, maybeSingle: async () => ({ data: { clock_punches_enabled: settings.clock }, error: null }) };
  return { supabase: { rpc: (fn: string, args?: unknown) => { const p = Promise.resolve(rpc(fn, args)); return Object.assign(p, { abortSignal: () => p }); }, from: () => chain } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "kiosk", signOut: vi.fn() }) }));
vi.mock("@/components/kiosk/KioskQrScanner", () => ({ KioskQrScanner: () => null }));

import BreakKioskPage from "./BreakKioskPage";

const ENDED = { shift_end: "2026-12-22T18:00:00+00:00", after_end: true };
const kinds = () => rpc.mock.calls.filter((c) => c[0] === "kiosk_punch").map((c) => (c[1] as { p_kind: string }).p_kind);
const asked = () => rpc.mock.calls.filter((c) => c[0] === "kiosk_shift_check").length;

function answer(check: () => Promise<Answer>, state = "off", since: string | null = null) {
  rpc.mockImplementation(async (fn) => {
    if (fn === "kiosk_whois") return { data: { employee_id: "e1", full_name: "Ivan Example", state, since, allowance_min: 75, used_min: 0, breaks: 0 }, error: null };
    if (fn === "kiosk_shift_check") return check();
    if (fn === "kiosk_punch") return { data: { punched_at: new Date().toISOString(), allowance_min: 75, used_min: 0, breaks: 0 }, error: null };
    return { data: null, error: null };
  });
}
const settle = async () => { for (let i = 0; i < 8; i++) await act(async () => {}); };
async function pass(code = "3870125") {
  for (const ch of code) { fireEvent.keyDown(window, { key: ch }); vi.advanceTimersByTime(8); }
  fireEvent.keyDown(window, { key: "Enter" });
  await settle();
}
const open = (station = "breaks") => render(<MemoryRouter initialEntries={[`/kiosk/breaks?station=${station}`]}><BreakKioskPage /></MemoryRouter>);

describe("a FOB passed after the shift ended", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-22T18:36:00Z")); rpc.mockReset(); localStorage.clear(); settings.clock = false; });
  afterEach(() => { vi.useRealTimers(); });

  it.each(["breaks", "break_start"])("%s: records nothing and says where to clock out", async (station) => {
    answer(async () => ({ data: ENDED, error: null }));
    open(station);
    await pass();
    expect(kinds()).toEqual([]);
    expect(screen.getByTestId("kiosk-shift-ended").textContent).toMatch(/Hi, Ivan\. Your shift ended at 18:00.*Clock out on TimeMoto.*Nothing has been recorded/);
    fireEvent.click(screen.getByRole("button", { name: "I'm going home" }));
    expect(screen.queryByTestId("kiosk-shift-ended")).toBeNull();
    expect(kinds()).toEqual([]);
  });

  it("somebody still working starts the break from that screen", async () => {
    answer(async () => ({ data: ENDED, error: null }));
    open();
    await pass();
    fireEvent.click(screen.getByRole("button", { name: /Still working: start break/ }));
    await settle();
    expect(kinds()).toEqual(["break_start"]);
  });

  it("goes back to the start by itself, with nothing recorded", async () => {
    answer(async () => ({ data: ENDED, error: null }));
    open();
    await pass();
    await act(async () => { vi.advanceTimersByTime(15_000); });
    expect(screen.queryByTestId("kiosk-shift-ended")).toBeNull();
    expect(kinds()).toEqual([]);
  });

  it("during the shift one pass still starts the break", async () => {
    answer(async () => ({ data: { ...ENDED, after_end: false }, error: null }));
    open();
    await pass();
    expect(kinds()).toEqual(["break_start"]);
  });

  it("before BLOCO 202 is applied the pass starts the break, as today", async () => {
    answer(async () => ({ data: null, error: { message: "Could not find the function public.kiosk_shift_check(p_fob) in the schema cache" } }));
    open();
    await pass();
    expect(kinds()).toEqual(["break_start"]);
  });

  it("a check that never answers does not hold the break back", async () => {
    answer(() => new Promise<Answer>(() => {}));
    open();
    await pass();
    expect(kinds()).toEqual([]);
    await act(async () => { vi.advanceTimersByTime(3_000); });
    await settle();
    expect(kinds()).toEqual(["break_start"]);
  });

  it("ending a break is one pass and is never questioned", async () => {
    answer(async () => ({ data: ENDED, error: null }), "break", "2026-12-22T17:50:00Z");
    open();
    await pass();
    expect(kinds()).toEqual(["break_end"]);
    expect(asked()).toBe(0);
  });
});
