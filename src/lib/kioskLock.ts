/**
 * Locking a break-kiosk tablet to its station (BLOCO 176).
 *
 * A tablet stands at one place: the reception starts breaks, the production floor ends
 * them. Unlocked, anybody can tap "Exit kiosk" or change `?station=` and end a break
 * from the kitchen. Locked, the tablet keeps its station whatever the address says, the
 * exit is gone, and only someone with the PIN set when it was locked gets out.
 *
 * The lock lives on the tablet (localStorage), because it is about the device and not
 * about the login: two tablets share the kiosk login and stand at different stations.
 * The PIN is stored as a SHA-256 hash, salted with the time it was set, never as typed.
 * Clearing the browser's site data also clears the lock — that is the way back for a
 * forgotten PIN, and it needs someone at the tablet's settings, not at its screen.
 */
import type { Station } from "@/lib/punches";

export const KIOSK_LOCK_KEY = "an.kiosk.lock.v1";
export const MIN_PIN = 4;
export const MAX_PIN = 8;

export interface KioskLock {
  station: Exclude<Station, "full"> | "full";
  /** The tablet's own PIN (BLOCO 176), hashed; empty for a central lock. */
  pinHash: string;
  lockedAt: string;
  /**
   * BLOCO 181: locked under the office's one kiosk PIN. The PIN lives on the server
   * (`kiosk_unlock`), so this tablet keeps no hash of it at all.
   */
  central?: boolean;
}

function storage(): Storage | null {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

function isStation(s: unknown): s is KioskLock["station"] {
  return s === "full" || s === "break_start" || s === "break_end" || s === "breaks";
}

export function readKioskLock(store: Storage | null = storage()): KioskLock | null {
  if (!store) return null;
  try {
    const raw = store.getItem(KIOSK_LOCK_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<KioskLock>;
    if (!isStation(v.station) || typeof v.pinHash !== "string" || typeof v.lockedAt !== "string") return null;
    if (v.central === true) return { station: v.station, pinHash: "", lockedAt: v.lockedAt, central: true };
    if (!v.pinHash) return null;
    return { station: v.station, pinHash: v.pinHash, lockedAt: v.lockedAt };
  } catch {
    return null;
  }
}

export function validPin(pin: string): boolean {
  return new RegExp(`^\\d{${MIN_PIN},${MAX_PIN}}$`).test(pin);
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function lockKiosk(station: KioskLock["station"], pin: string, now: Date = new Date(), store: Storage | null = storage()): Promise<KioskLock> {
  if (!validPin(pin)) throw new Error(`The PIN is ${MIN_PIN} to ${MAX_PIN} digits`);
  const lockedAt = now.toISOString();
  const lock: KioskLock = { station, lockedAt, pinHash: await hashPin(pin, lockedAt) };
  store?.setItem(KIOSK_LOCK_KEY, JSON.stringify(lock));
  return lock;
}

/** Locks the tablet under the office's one PIN (BLOCO 181): no PIN typed here. */
export function lockKioskCentral(station: KioskLock["station"], now: Date = new Date(), store: Storage | null = storage()): KioskLock {
  const lock: KioskLock = { station, lockedAt: now.toISOString(), pinHash: "", central: true };
  store?.setItem(KIOSK_LOCK_KEY, JSON.stringify(lock));
  return lock;
}

/** Removes the lock, once the server has said the office PIN was right. */
export function clearKioskLock(store: Storage | null = storage()): void {
  store?.removeItem(KIOSK_LOCK_KEY);
}

/** True and the lock removed when the PIN matches; false and nothing changed otherwise. */
export async function unlockKiosk(pin: string, store: Storage | null = storage()): Promise<boolean> {
  const lock = readKioskLock(store);
  if (!lock) return true;
  // A central lock opens only through the server; this tablet holds nothing to compare.
  if (lock.central) return false;
  if (!validPin(pin)) return false;
  if ((await hashPin(pin, lock.lockedAt)) !== lock.pinHash) return false;
  store?.removeItem(KIOSK_LOCK_KEY);
  return true;
}

/** The station a locked tablet keeps; the address decides only when it is not locked. */
export function effectiveStation(lock: KioskLock | null, fromUrl: Station): Station {
  return lock ? lock.station : fromUrl;
}
