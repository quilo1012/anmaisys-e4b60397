import { useEffect } from "react";
import { useAppUpdater } from "@/hooks/useAppUpdater";

/** How long the start screen must sit untouched before the kiosk reloads itself. */
export const KIOSK_QUIET_MS = 60_000;
/** A reload that did not bring the new build is not tried again straight away. */
export const KIOSK_RELOAD_GAP_MS = 30 * 60_000;
const LAST_RELOAD_KEY = "kiosk.autoReloadAt";

/** iPads report themselves as a Mac; the touch points tell them apart. */
export const isAppleTablet = (nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator): boolean =>
  /iPad|iPhone/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);

export function mayAutoReload(now: number, last: number): boolean {
  return !Number.isFinite(last) || last <= 0 || now - last >= KIOSK_RELOAD_GAP_MS;
}

/**
 * New builds reach a wall tablet without anybody pressing "Update now".
 *
 * Only from a start screen left alone for a minute, and only once the server has just
 * answered: a reload with no server leaves the wall with a browser error page.
 *
 * Never on an iPad. After a reload Safari may need one touch before a keyboard-mode FOB
 * reader is heard, so a reload nobody saw could leave the reader dead. There the header's
 * Update button does it, with somebody there to see it come back.
 */
export function useKioskAutoUpdate(quiet: boolean) {
  const { updateReady, reloadNow } = useAppUpdater();
  useEffect(() => {
    if (!updateReady || !quiet || isAppleTablet()) return;
    let stopped = false;
    let timer: number;
    const arm = () => { window.clearTimeout(timer); timer = window.setTimeout(go, KIOSK_QUIET_MS); };
    const go = async () => {
      try {
        if (!mayAutoReload(Date.now(), Number(localStorage.getItem(LAST_RELOAD_KEY)))) return;
        const res = await fetch(`/index.html?_=${Date.now()}`, { cache: "no-store" });
        if (stopped) return;
        if (!res.ok) { arm(); return; }
        // Written before the reload: where it cannot be kept, no reload, so never a loop.
        localStorage.setItem(LAST_RELOAD_KEY, String(Date.now()));
        reloadNow();
      } catch { if (!stopped) arm(); }
    };
    arm();
    // A FOB being read or a finger on the glass starts the minute again.
    window.addEventListener("keydown", arm);
    window.addEventListener("pointerdown", arm);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("keydown", arm);
      window.removeEventListener("pointerdown", arm);
    };
  }, [updateReady, quiet, reloadNow]);
  return { updateReady, reloadNow };
}
