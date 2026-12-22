/**
 * 22/12/2026: an admin login could start a break on this page and never end it — the
 * server ends breaks only for a kiosk login. Any other login now records nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({ role: "admin", rpc: vi.fn(async (_fn: string) => ({ data: false, error: null })) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (fn: string) => h.rpc(fn) } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: h.role, signOut: vi.fn() }) }));
vi.mock("@/components/kiosk/KioskQrScanner", () => ({ KioskQrScanner: () => null }));

import BreakKioskPage from "./BreakKioskPage";

const asked = () => h.rpc.mock.calls.map((c) => c[0]).filter((f) => f === "kiosk_whois" || f === "kiosk_punch");
const open = () => render(<MemoryRouter initialEntries={["/kiosk/breaks?station=breaks"]}><BreakKioskPage /></MemoryRouter>);

describe("the kiosk opened with a login that is not a kiosk's", () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); h.rpc.mockClear(); });
  afterEach(() => { vi.useRealTimers(); });

  it.each(["admin", "manager", "operator"])("%s: says so and records nothing when a FOB is passed", async (role) => {
    h.role = role;
    open();
    expect(screen.getByTestId("kiosk-wrong-login").textContent).toContain("not signed in as a kiosk");
    expect(screen.queryByRole("button", { name: /Type code/ })).toBeNull();
    for (const ch of "3870125") { fireEvent.keyDown(window, { key: ch }); vi.advanceTimersByTime(8); }
    fireEvent.keyDown(window, { key: "Enter" });
    await act(async () => {});
    expect(asked()).toEqual([]);
    expect(screen.getByText("Not recorded")).toBeTruthy();
  });

  it("a kiosk login sees no such notice", () => {
    h.role = "kiosk";
    open();
    expect(screen.queryByTestId("kiosk-wrong-login")).toBeNull();
    expect(screen.getByRole("button", { name: /Type code/ })).toBeTruthy();
  });
});
