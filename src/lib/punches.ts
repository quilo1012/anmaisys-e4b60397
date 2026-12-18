/**
 * Clock in, breaks and clock out from the FOB kiosk (BLOCO 174), read into who is where.
 *
 * The same rules as `punch_state()` in the database, so the panel and the kiosk never
 * disagree about a person: the last punch decides, and a clock-in with no clock-out
 * after 16 hours is a forgotten clock-out, not a shift still running.
 *
 * These punches are a record of their own. They are not the board (the plan) and not
 * TimeMoto (the door), and nothing here reads or corrects either.
 */

export type PunchKind = "clock_in" | "break_start" | "break_end" | "clock_out";
export type PunchState = "off" | "in" | "break";

export interface Punch {
  id: string;
  employee_id: string;
  kind: PunchKind | string;
  punched_at: string;
  source?: string | null;
}

export const STALE_SHIFT_MS = 16 * 60 * 60 * 1000;

export const PUNCH_LABEL: Record<PunchKind, string> = {
  clock_in: "Clock in",
  break_start: "Start break",
  break_end: "End break",
  clock_out: "Clock out",
};

/** What the kiosk offers somebody, in the order the buttons are drawn. */
export function allowedPunches(state: PunchState): PunchKind[] {
  if (state === "off") return ["clock_in"];
  if (state === "in") return ["break_start", "clock_out"];
  return ["break_end", "clock_out"];
}

export interface PersonNow {
  employee_id: string;
  state: PunchState;
  /** When the current state began: the clock-in, or the start of the break. */
  since: string | null;
  clockedInAt: string | null;
  /** Minutes on the break in progress, if any. */
  breakMin: number;
  /** Minutes of finished and current breaks since this clock-in. */
  breakTotalMin: number;
  breaks: number;
  overLimit: boolean;
}

const ms = (iso: string) => new Date(iso).getTime();
const byTime = (a: Punch, b: Punch) => ms(a.punched_at) - ms(b.punched_at) || a.id.localeCompare(b.id);

/**
 * Where one person stands, from their punches (any order). `null` when they have no
 * shift open: never punched, clocked out, or a clock-in older than 16 hours.
 */
export function personNow(punches: readonly Punch[], now: Date, breakLimitMin: number): PersonNow | null {
  if (punches.length === 0) return null;
  const sorted = [...punches].sort(byTime);
  const last = sorted[sorted.length - 1];
  if (last.kind === "clock_out") return null;
  let startIdx = -1;
  for (let i = sorted.length - 1; i >= 0; i--) if (sorted[i].kind === "clock_in") { startIdx = i; break; }
  if (startIdx < 0) return null;
  const clockIn = sorted[startIdx];
  if (now.getTime() - ms(clockIn.punched_at) > STALE_SHIFT_MS) return null;

  let total = 0;
  let breaks = 0;
  let openSince: number | null = null;
  for (const p of sorted.slice(startIdx + 1)) {
    if (p.kind === "break_start") { openSince = ms(p.punched_at); breaks++; }
    else if (p.kind === "break_end" && openSince !== null) { total += ms(p.punched_at) - openSince; openSince = null; }
  }
  const breakMs = openSince !== null ? Math.max(0, now.getTime() - openSince) : 0;
  total += breakMs;
  const breakMin = Math.floor(breakMs / 60000);
  const state: PunchState = last.kind === "break_start" ? "break" : "in";
  return {
    employee_id: last.employee_id,
    state,
    since: last.punched_at,
    clockedInAt: clockIn.punched_at,
    breakMin,
    breakTotalMin: Math.floor(total / 60000),
    breaks,
    overLimit: state === "break" && breakMin >= breakLimitMin,
  };
}

/** Everybody with a shift open now, the ones over their break limit first. */
export function whoIsInNow(punches: readonly Punch[], now: Date, breakLimitMin: number): PersonNow[] {
  const byPerson = new Map<string, Punch[]>();
  for (const p of punches) byPerson.set(p.employee_id, [...(byPerson.get(p.employee_id) ?? []), p]);
  const out: PersonNow[] = [];
  for (const list of byPerson.values()) {
    const n = personNow(list, now, breakLimitMin);
    if (n) out.push(n);
  }
  const rank = (p: PersonNow) => (p.overLimit ? 0 : p.state === "break" ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b) || b.breakMin - a.breakMin);
}

/** The FOB number as the database stores it (`fob_norm`): digits without leading zeros. */
export function fobNorm(raw: string): string {
  const s = raw.replace(/\s/g, "");
  if (!s) return "";
  if (/^\d+$/.test(s)) return s.replace(/^0+/, "") || "0";
  return s.toUpperCase();
}

const LONDON_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const londonTime = (iso: string | null | undefined) => (iso ? LONDON_TIME.format(new Date(iso)) : "—");

export function minutesLabel(min: number): string {
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}
