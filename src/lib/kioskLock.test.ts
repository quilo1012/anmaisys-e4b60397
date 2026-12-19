import { describe, expect, it } from "vitest";
import { clearKioskLock, effectiveStation, KIOSK_LOCK_KEY, lockKiosk, lockKioskCentral, readKioskLock, unlockKiosk, validPin } from "./kioskLock";

function memoryStore(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

describe("kiosk lock", () => {
  it("keeps the locked station whatever the address says", async () => {
    const store = memoryStore();
    await lockKiosk("break_end", "2468", new Date("2026-12-18T23:00:00Z"), store);
    const lock = readKioskLock(store);
    expect(lock?.station).toBe("break_end");
    expect(effectiveStation(lock, "break_start")).toBe("break_end");
    expect(effectiveStation(null, "break_start")).toBe("break_start");
  });

  it("never stores the PIN as typed", async () => {
    const store = memoryStore();
    await lockKiosk("break_start", "135790", new Date(), store);
    expect(store.getItem(KIOSK_LOCK_KEY)).not.toContain("135790");
  });

  it("stays locked on a wrong PIN and opens on the right one", async () => {
    const store = memoryStore();
    await lockKiosk("break_start", "1234", new Date(), store);
    expect(await unlockKiosk("4321", store)).toBe(false);
    expect(readKioskLock(store)).not.toBeNull();
    expect(await unlockKiosk("1234", store)).toBe(true);
    expect(readKioskLock(store)).toBeNull();
  });

  it("refuses a PIN that is too short or not digits", async () => {
    expect(validPin("123")).toBe(false);
    expect(validPin("12a4")).toBe(false);
    expect(validPin("123456789")).toBe(false);
    await expect(lockKiosk("break_start", "12", new Date(), memoryStore())).rejects.toThrow();
  });

  it("ignores a damaged lock instead of trapping the tablet", () => {
    const store = memoryStore();
    store.setItem(KIOSK_LOCK_KEY, "{not json");
    expect(readKioskLock(store)).toBeNull();
    store.setItem(KIOSK_LOCK_KEY, JSON.stringify({ station: "kitchen", pinHash: "x", lockedAt: "y" }));
    expect(readKioskLock(store)).toBeNull();
  });

  it("a central lock keeps no PIN on the tablet and opens only through the server", async () => {
    const store = memoryStore();
    lockKioskCentral("break_end", new Date("2026-12-19T10:30:00Z"), store);
    const lock = readKioskLock(store);
    expect(lock).toMatchObject({ station: "break_end", central: true, pinHash: "" });
    expect(effectiveStation(lock, "break_start")).toBe("break_end");
    // No local PIN opens it, not even an empty one.
    expect(await unlockKiosk("1234", store)).toBe(false);
    expect(await unlockKiosk("", store)).toBe(false);
    expect(readKioskLock(store)).not.toBeNull();
    clearKioskLock(store);
    expect(readKioskLock(store)).toBeNull();
  });

  it("does not read a local lock without its hash as open", () => {
    const store = memoryStore();
    store.setItem(KIOSK_LOCK_KEY, JSON.stringify({ station: "break_start", pinHash: "", lockedAt: "x" }));
    expect(readKioskLock(store)).toBeNull();
  });
});
