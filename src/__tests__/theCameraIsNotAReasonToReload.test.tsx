import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useAppUpdater, holdAppReload } from "@/hooks/useAppUpdater";

/**
 * 19/12/2026, WO #1925, an engineer on an iPhone: he started the job at 11:12, tapped
 * "Before" and then "After" for the photos, and finished at 12:20 with no photo at all.
 * Not one upload reached Storage — no request to `wo-photos`, no orphan object, no error
 * on the server. What the logs do show is the app starting from scratch on that phone at
 * 11:14, 12:18 and 12:19, each time a moment after he opened the camera.
 *
 * That day `main` was merged and published seven times. `useAppUpdater` reloads the page
 * as soon as it goes to the background with a new build pending — "zero interruption" —
 * and opening the camera from a file input *is* the page going to the background on a
 * phone. So the reload landed while the camera was open, the photo came back to a page
 * that no longer existed, and the only thing he could still do was finish without it.
 *
 * Choosing a file and sending it are work in progress, exactly what the updater promises
 * never to wipe: a new build waits until both are over.
 */

const OLD = '<script type="module" src="/assets/index-OLD.js"></script>';
const NEW = '<script type="module" src="/assets/index-NEW.js"></script>';

let visibility: DocumentVisibilityState = "visible";
const goTo = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("a new build never reloads the page while a photo is being taken or sent", () => {
  const realFetch = global.fetch;
  const reload = vi.fn();

  beforeEach(() => {
    reload.mockClear();
    visibility = "visible";
    document.head.innerHTML = OLD;
    document.body.innerHTML = "";
    vi.stubGlobal("location", { href: window.location.href, pathname: "/", reload });
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    global.fetch = vi.fn(async () => ({ ok: true, text: async () => NEW })) as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Mounts the updater and lets it find the new build while the page is in use. */
  const withPendingUpdate = async () => {
    const hook = renderHook(() => useAppUpdater());
    // Coming back to the foreground is one of the moments it checks.
    await act(async () => { goTo("visible"); await Promise.resolve(); await Promise.resolve(); });
    await vi.waitFor(() => expect(hook.result.current.updateReady).toBe(true));
    return hook;
  };

  const fileInput = () => {
    const input = document.createElement("input");
    input.type = "file";
    document.body.appendChild(input);
    return input;
  };

  it("still reloads in the background when nothing is in progress (unchanged)", async () => {
    await withPendingUpdate();
    act(() => goTo("hidden"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload when the camera / file picker takes the page to the background", async () => {
    await withPendingUpdate();
    const input = fileInput();

    act(() => { input.click(); goTo("hidden"); });

    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload when the new build is first found while the camera is open", async () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useAppUpdater());
      const input = fileInput();

      act(() => { input.click(); goTo("hidden"); });
      // The 15 s check firing while the camera is up.
      await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });

      expect(reload).not.toHaveBeenCalled();
      // It is not lost: it waits as a pending update, and goes on the next trip out.
      expect(result.current.updateReady).toBe(true);
      act(() => { goTo("visible"); input.dispatchEvent(new Event("change", { bubbles: true })); goTo("hidden"); });
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not reload while the photo is still being sent", async () => {
    await withPendingUpdate();
    const release = holdAppReload();

    act(() => goTo("hidden"));
    expect(reload).not.toHaveBeenCalled();

    // Sent: the next trip to the background picks up the new build as before.
    release();
    act(() => { goTo("visible"); goTo("hidden"); });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("goes back to reloading once the photo has been chosen", async () => {
    await withPendingUpdate();
    const input = fileInput();

    act(() => { input.click(); goTo("hidden"); });
    act(() => { goTo("visible"); input.dispatchEvent(new Event("change", { bubbles: true })); });
    act(() => goTo("hidden"));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("goes back to reloading when the camera is cancelled", async () => {
    await withPendingUpdate();
    const input = fileInput();

    act(() => { input.click(); goTo("hidden"); });
    act(() => { goTo("visible"); input.dispatchEvent(new Event("cancel", { bubbles: true })); });
    act(() => goTo("hidden"));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a release called twice does not undo someone else's hold", async () => {
    await withPendingUpdate();
    const a = holdAppReload();
    const b = holdAppReload();
    a();
    a();
    act(() => goTo("hidden"));
    expect(reload).not.toHaveBeenCalled();
    b();
  });
});
