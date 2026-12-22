import { useSyncExternalStore } from "react";

/**
 * Whether the server answers, as `AppBanners` last found it.
 *
 * AppBanners already probes the server for the whole app. The break kiosk says "No
 * connection" in its own words instead of showing that bar, so it reads the same answer
 * from here rather than running a second probe.
 */
let up = true;
const listeners = new Set<() => void>();

export function setServerUp(next: boolean): void {
  if (next === up) return;
  up = next;
  listeners.forEach((l) => l());
}

export const useServerUp = (): boolean =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => up);
