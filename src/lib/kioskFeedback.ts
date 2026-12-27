/**
 * Small things that make the break kiosk easier to trust on a wall (review, 19/12/2026).
 */

/**
 * What a person at the kiosk reads when a request fails. The database's own refusals
 * ("Already on a break", "Not on a break") are already written for them and pass
 * through; a dropped connection arrives as the browser's "Failed to fetch" / "Load
 * failed", which means nothing to someone holding a FOB.
 */
export function kioskErrorText(raw: string | null | undefined): string {
  const m = (raw ?? "").trim();
  if (!m) return "Something went wrong. Try again, or ask your supervisor.";
  // The kiosk's own time limit (KIOSK_CALL_MS) cancels the call: the browser says "aborted".
  if (/abort/i.test(m)) return "The server didn't answer in time. Nothing was recorded. Try again.";
  if (/failed to fetch|load failed|networkerror|network request failed|fetch failed|timeout|timed out|ERR_INTERNET|offline/i.test(m)) {
    return "No connection. Check the tablet's wifi and try again.";
  }
  if (/jwt|token|not authenticated|cannot use the break kiosk/i.test(m)) {
    return "This tablet is not signed in to the kiosk. Ask your supervisor.";
  }
  // The server's rule (BLOCO 184), read by somebody who may well be standing at that kiosk.
  if (/^end your break at the production kiosk/i.test(m)) {
    return "This tablet's login cannot end a break. Use another kiosk, or ask your supervisor to check this tablet's login.";
  }
  // The database's refusals (kiosk_punch), said to the person and with what to do next
  // (audit 26/12/2026: each one says what happened and how to go on).
  for (const [pattern, text] of REFUSALS) if (pattern.test(m)) return text;
  return m;
}

const REFUSALS: [RegExp, string][] = [
  [/^already clocked in$/i, "You're already clocked in. To go home, choose Clock out."],
  [/^not clocked in$/i, "You're not clocked in at this kiosk. If you clocked in on TimeMoto, clock out on TimeMoto."],
  [/^already on a break$/i, "You're already on a break. Pass your FOB again when you're back to end it."],
  [/^not on a break$/i, "You're not on a break, so there is no break to end."],
  [/^on a break: end it first$/i, "You're on a break. End it first, then clock in."],
  [/^this fob or timemoto id is not registered/i, "This FOB or ID isn't registered to anyone. Ask your supervisor to add it."],
  [/^clock in and clock out are switched off/i, "Clock in and clock out are off at the kiosk. Use TimeMoto. Breaks work as usual."],
];

/**
 * How long the kiosk waits for the server before it says so (audit 26/12/2026, M1).
 * The app's own limit for a function call is 120 s, and a stalled save held the kiosk
 * on a spinner all that time while the queue behind it was ignored.
 */
export const KIOSK_CALL_MS = 10_000;

/**
 * Whether a failed call was refused by the database, so nothing was saved and the
 * message can be shown as it is. Anything else (no connection, the time limit, a
 * reply lost on the way back) leaves it unknown whether the punch was saved (H3).
 */
export function isRefusal(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code ?? "").trim();
  if (/failed to fetch|load failed|networkerror|network request failed|fetch failed|timeout|timed out|abort|ERR_INTERNET|offline/i.test(error.message ?? "")) return false;
  return /^(P0001|P0002|42501|22023|PGRST\d{3})$/.test(code);
}

type State = "off" | "in" | "break";

/**
 * After a punch whose answer never arrived, what the person's state now says (H3).
 * The state is the server's, read again: "saved" when it moved the way the punch moves
 * it, "not_saved" when it is still what it was, "unknown" when it could not be read or
 * moved some other way. A punch started minutes ago by somebody else at another kiosk
 * reads the same as this one; within the minute that is the same person passing once.
 */
export function savedAfterAll(kind: "clock_in" | "break_start" | "break_end" | "clock_out", before: State,
  after: { state: State } | null): "saved" | "not_saved" | "unknown" {
  if (!after) return "unknown";
  const moved = kind === "clock_in" ? after.state === "in"
    : kind === "break_start" ? after.state === "break"
    : kind === "break_end" ? before === "break" && after.state !== "break"
    : before !== "off" && after.state === "off";
  if (moved) return "saved";
  return after.state === before ? "not_saved" : "unknown";
}

/**
 * The same FOB passed twice in a row: the reader often fires twice when a FOB is held
 * on it, and people pass it again "to be sure". Right after a punch went through, a
 * second pass of the same code would only replace "Break started" with "Already on a
 * break" — so it is ignored for a few seconds.
 */
export const REPEAT_PASS_MS = 8_000;

export function isRepeatPass(code: string, last: { code: string; at: number } | null, now: number): boolean {
  return !!last && last.code === code && now - last.at < REPEAT_PASS_MS;
}

/** A short beep: two rising notes for done, one low note for a refusal. Never throws. */
let ctx: AudioContext | null = null;
export function kioskBeep(kind: "ok" | "error"): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const notes = kind === "ok" ? [880, 1320] : [220];
    notes.forEach((hz, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      const t = ctx!.currentTime + i * 0.12;
      o.frequency.value = hz;
      o.type = "sine";
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === "ok" ? 0.11 : 0.35));
      o.connect(g).connect(ctx!.destination);
      o.start(t);
      o.stop(t + 0.4);
    });
  } catch { /* no sound on this device */ }
}

// BLOCO 196: the board check the kiosk makes after a punch (`kiosk_board_check`).
export type BoardCheck = { day: string; status: string | null; on_board: boolean };
export type BoardNote = { title: string };
/** What the done screen says when the board has no working row for the person today. */
export function boardNoteOf(b: BoardCheck | null): BoardNote | null {
  if (!b || b.on_board) return null;
  const why: Record<string, string> = { holiday: "marked on holiday", sick: "marked off sick", unpaid: "marked on unpaid leave" };
  return { title: b.status && why[b.status] ? `You are ${why[b.status]} on today's board` : "You are not on today's board" };
}

// BLOCO 202: whether the person's shift is over, asked before a pass starts a break.
export type ShiftCheck = { shift_end: string | null; after_end: boolean };
/** The end of the shift when it has passed; null when it has not, or is not known. */
export function endedShiftOf(c: ShiftCheck | null): string | null {
  return c?.after_end && c.shift_end ? c.shift_end : null;
}
