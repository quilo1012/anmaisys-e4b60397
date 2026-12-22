import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const rpc = vi.fn(async (_fn: string, _args?: unknown) => ({ data: null, error: null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (fn: string, args?: unknown) => rpc(fn, args) } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "kiosk", signOut: vi.fn() }) }));
vi.mock("@/components/kiosk/KioskQrScanner", () => ({ KioskQrScanner: () => null }));

import BreakKioskPage from "./BreakKioskPage";

const whois = () => rpc.mock.calls.filter((c) => c[0] === "kiosk_whois").map((c) => (c[1] as { p_fob: string }).p_fob);

function typeAtWindow(s: string) {
  for (const ch of s) { fireEvent.keyDown(window, { key: ch }); vi.advanceTimersByTime(8); }
}

describe("the kiosk takes the FOB reader however it ends a number", () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockClear(); localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  const open = () => render(<MemoryRouter><BreakKioskPage /></MemoryRouter>);

  it("Enter", async () => {
    open();
    typeAtWindow("3870125");
    fireEvent.keyDown(window, { key: "Enter" });
    await act(async () => {});
    expect(whois()).toEqual(["3870125"]);
  });

  it("Tab", async () => {
    open();
    typeAtWindow("3870125");
    fireEvent.keyDown(window, { key: "Tab" });
    await act(async () => {});
    expect(whois()).toEqual(["3870125"]);
  });

  it("no end key at all: looked up once the reader goes quiet", async () => {
    open();
    typeAtWindow("0003870125");
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(whois()).toEqual(["0003870125"]);
  });

  it("typed into the invisible box, as Android does", async () => {
    const { getByTestId } = open();
    const box = getByTestId("fob-catcher") as HTMLInputElement;
    for (const ch of "3870125") { fireEvent.input(box, { target: { value: ch } }); vi.advanceTimersByTime(8); }
    fireEvent.keyDown(box, { key: "Enter" });
    await act(async () => {});
    expect(whois()).toEqual(["3870125"]);
  });
});

// 22/12/2026: on a phone, touching the page to scroll focused the hidden box, and iOS
// Safari jumped back to the top with the keyboard bar up. Only a tap readies it now.
describe("the hidden FOB box is readied by a tap, not by the start of a scroll", () => {
  beforeEach(() => { vi.useFakeTimers(); rpc.mockClear(); localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  it("a pointer going down (a scroll starting) leaves the focus where it is; a tap moves it", () => {
    const { getByTestId, getByText } = render(<MemoryRouter><BreakKioskPage /></MemoryRouter>);
    const box = getByTestId("fob-catcher") as HTMLInputElement;
    const footer = getByText(/Something wrong with a punch/);
    box.blur();
    fireEvent.pointerDown(footer);
    expect(document.activeElement).not.toBe(box);
    fireEvent.click(footer);
    expect(document.activeElement).toBe(box);
  });
});
