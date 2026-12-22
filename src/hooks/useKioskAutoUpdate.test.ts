import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const h = vi.hoisted(() => ({ ready: true, reload: vi.fn() }));
vi.mock("@/hooks/useAppUpdater", () => ({ useAppUpdater: () => ({ updateReady: h.ready, reloadNow: h.reload }) }));

import { isAppleTablet, KIOSK_QUIET_MS, useKioskAutoUpdate } from "./useKioskAutoUpdate";

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("the kiosk updates itself", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    h.ready = true;
    h.reload.mockClear();
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("after a quiet minute on the start screen, and only once", async () => {
    const first = renderHook(() => useKioskAutoUpdate(true));
    await wait(KIOSK_QUIET_MS - 1_000);
    expect(h.reload).not.toHaveBeenCalled();
    await wait(2_000);
    expect(h.reload).toHaveBeenCalledTimes(1);
    first.unmount();
    // The page came back still on the old build: no loop.
    renderHook(() => useKioskAutoUpdate(true));
    await wait(KIOSK_QUIET_MS * 3);
    expect(h.reload).toHaveBeenCalledTimes(1);
  });

  it("not while somebody is using it", async () => {
    renderHook(() => useKioskAutoUpdate(false));
    await wait(KIOSK_QUIET_MS * 2);
    expect(h.reload).not.toHaveBeenCalled();
  });

  it("a FOB being read starts the minute again", async () => {
    renderHook(() => useKioskAutoUpdate(true));
    await wait(KIOSK_QUIET_MS - 1_000);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "3" }));
    await wait(5_000);
    expect(h.reload).not.toHaveBeenCalled();
  });

  it("not when the server does not answer", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderHook(() => useKioskAutoUpdate(true));
    await wait(KIOSK_QUIET_MS * 2);
    expect(h.reload).not.toHaveBeenCalled();
  });

  it("knows an iPad that says it is a Mac", () => {
    expect(isAppleTablet({ userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 5 })).toBe(true);
    expect(isAppleTablet({ userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 0 })).toBe(false);
    expect(isAppleTablet({ userAgent: "Mozilla/5.0 (Linux; Android 14)", maxTouchPoints: 5 })).toBe(false);
  });
});
