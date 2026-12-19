/**
 * What a USB FOB reader types, turned into one code (19/12/2026, no SQL).
 *
 * A 125 kHz reader is a keyboard: it types the FOB's number very fast and usually
 * presses Enter. Not every reader ends the same way, though — some press Tab, some
 * press nothing at all — and the evacuation system on the same tablet and reader takes
 * all three. So does this:
 *
 *   - Enter or Tab ends the code;
 *   - otherwise a short silence after a fast burst ends it (a reader types a whole
 *     number in a few dozen ms; a person on a keyboard is far slower, and on the
 *     tablet nobody types into this anyway);
 *   - a long pause between two keys starts a new number, so a stray key never glues
 *     onto the next FOB.
 *
 * Pure: the caller hands in each key with its time and runs `due()` on a timer, so the
 * rules are tested without a browser.
 */
export const GAP_MS = 1000;       // longer than this between keys: a new number
export const QUIET_MS = 250;      // this long silent after a fast burst: the code is done
export const FAST_MS = 60;        // keys this close together are a reader, not a person
export const MIN_LEN = 4;

export interface FobReader {
  /** A key as `KeyboardEvent.key` gives it. Returns a finished code, or null. */
  key(k: string, at: number): string | null;
  /** Characters that arrived as text (an input box on Android) rather than as keys. */
  text(s: string, at: number): string | null;
  /** Call on a timer: returns the code once the reader has gone quiet, or null. */
  due(now: number): string | null;
  reset(): void;
}

export function createFobReader(): FobReader {
  let buf = "";
  let last = 0;
  let fast = true; // every gap in the current burst so far was reader-fast

  const take = (): string | null => {
    const code = buf.trim();
    buf = ""; fast = true;
    return code.length >= MIN_LEN ? code : null;
  };
  const add = (ch: string, at: number) => {
    if (at - last > GAP_MS) { buf = ""; fast = true; }
    else if (buf && at - last > FAST_MS) fast = false;
    last = at;
    buf += ch;
  };

  return {
    key(k, at) {
      if (k === "Enter" || k === "Tab") {
        if (at - last > GAP_MS) { buf = ""; return null; }
        return take();
      }
      if (k.length === 1 && /[0-9A-Za-z:]/.test(k)) add(k, at);
      return null;
    },
    text(s, at) {
      let out: string | null = null;
      for (const ch of s) {
        if (ch === "\n" || ch === "\r" || ch === "\t") out = take() ?? out;
        else if (/[0-9A-Za-z:]/.test(ch)) add(ch, at);
      }
      return out;
    },
    due(now) {
      if (!buf || now - last < QUIET_MS) return null;
      if (!fast) { if (now - last > GAP_MS) { buf = ""; fast = true; } return null; }
      return take();
    },
    reset() { buf = ""; last = 0; fast = true; },
  };
}
