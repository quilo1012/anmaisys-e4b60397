import { isOverBreakLimit } from "./breakRule";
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

/** What the kiosk offers somebody, in the order the buttons are drawn (the full kiosk). */
export function allowedPunches(state: PunchState): PunchKind[] {
  if (state === "off") return ["clock_in", "break_start"];
  if (state === "in") return ["break_start", "clock_out"];
  return ["break_end", "clock_out"];
}

/**
 * Clock in / clock out are switched off for now (owner, 20/12/2026, BLOCO 190): the full
 * kiosk offers only the break buttons until `punch_settings.clock_punches_enabled` is
 * turned on. Everything for clocking stays in place — the kinds, `punch_state`, the
 * buttons — and the database refuses a kiosk clock punch while it is off. Breaks are
 * never affected.
 */
export const CLOCK_PUNCHES_ENABLED_DEFAULT = false;
export function kioskPunches(state: PunchState, clockEnabled: boolean = CLOCK_PUNCHES_ENABLED_DEFAULT): PunchKind[] {
  const all = allowedPunches(state);
  return clockEnabled ? all : all.filter((k) => k !== "clock_in" && k !== "clock_out");
}

/**
 * A kiosk can be a fixed station: the reception starts breaks, the production floor
 * ends them. One pass of the FOB is the punch, no button, so nobody ends a break while
 * still in the kitchen — the end is only ever recorded at the floor.
 */
/*
 * `breaks` (owner's decision, 19/12/2026): one tablet inside production, by a camera,
 * starts AND ends breaks. A pass starts a break for someone working and ends it for
 * someone on one, so nobody has to know which tablet is which. The walk to the kitchen
 * and back, hand washing, coat, hairnet and beard cover all fall inside the break, which
 * is what the 5 min of tolerance per break is for (`breakRule`).
 */
export type Station = "full" | "break_start" | "break_end" | "breaks";
export function stationOf(param: string | null | undefined): Station {
  return param === "break_start" || param === "break_end" || param === "breaks" ? param : "full";
}
export const STATION_LABEL: Record<Station, string> = {
  full: "Clock & breaks",
  break_start: "Break start · Reception",
  break_end: "Break end · Production",
  breaks: "Breaks · Production",
};

/** A pass this soon after a break started never ends it: a second pass by mistake. */
export const MIN_BREAK_BEFORE_END_MIN = 2;

/**
 * What a pass does at the `breaks` station: start a break, end it, or — when the break
 * started moments ago — nothing, so a FOB passed twice does not end it at once.
 */
export function autoPunch(state: PunchState, since: string | null, now: Date): "break_start" | "break_end" | "too_soon" {
  if (state !== "break") return "break_start";
  const startedMs = since ? new Date(since).getTime() : 0;
  if (startedMs && now.getTime() - startedMs < MIN_BREAK_BEFORE_END_MIN * 60_000) return "too_soon";
  return "break_end";
}

/**
 * What a pass does at the `breaks` station, with the TimeMoto backup in mind (owner,
 * 21/12/2026): clock in / clock out at the kiosk only when TimeMoto is not working,
 * and only once the office switches it on (`punch_settings.clock_punches_enabled`).
 *
 * Switched off, nothing changes: a pass starts or ends a break (`autoPunch`).
 * Switched on, a pass can no longer tell a break from going home, nor a break from
 * arriving (anyone who clocked in on TimeMoto before it failed is "off" here), so for
 * somebody who is not on a break the kiosk asks, with the buttons the database accepts
 * (`kioskPunches`). Ending a break stays one pass: there is nothing to ask.
 */
export function breaksStationPass(state: PunchState, since: string | null, now: Date, clockEnabled: boolean): "break_start" | "break_end" | "too_soon" | "ask" {
  if (clockEnabled && state !== "break") return "ask";
  return autoPunch(state, since, now);
}

export interface PersonNow {
  employee_id: string;
  state: PunchState;
  /** When the current state began: the clock-in, or the start of the break. */
  since: string | null;
  clockedInAt: string | null;
  /** Minutes on the break in progress, if any. */
  breakMin: number;
  /** Minutes of finished and current breaks this shift. */
  breakTotalMin: number;
  breaks: number;
  /** The shift's whole break entitlement (1h15 on a 12-hour rota, 1h on an 8-hour one). */
  allowanceMin: number;
  /** What is left of it; negative when the shift has taken more. */
  remainingMin: number;
  overLimit: boolean;
}

/** How much break this person's shift has, and where the shift began (`breaks_people`). */
export interface Allowance {
  allowanceMin: number;
  shiftStart?: string | null;
}

const ms = (iso: string) => new Date(iso).getTime();
const byTime = (a: Punch, b: Punch) => ms(a.punched_at) - ms(b.punched_at) || a.id.localeCompare(b.id);

/**
 * Where one person stands, from their punches (any order). Only the last 16 hours count,
 * and only what came after the last clock-out. A break needs no kiosk clock-in: the
 * shift's clock-in is usually TimeMoto. `null` when they are neither on a break nor
 * clocked in at a kiosk.
 */
export function personNow(punches: readonly Punch[], now: Date, allowance: Allowance): PersonNow | null {
  const from = now.getTime() - STALE_SHIFT_MS;
  const recent = [...punches].filter((p) => ms(p.punched_at) > from).sort(byTime);
  let lastOut = -1;
  recent.forEach((p, i) => { if (p.kind === "clock_out") lastOut = i; });
  const cur = recent.slice(lastOut + 1);
  if (cur.length === 0) return null;

  const clockIns = cur.filter((p) => p.kind === "clock_in");
  const breakPunches = cur.filter((p) => p.kind === "break_start" || p.kind === "break_end");
  const lastBreak = breakPunches[breakPunches.length - 1];
  const onBreak = lastBreak?.kind === "break_start";
  if (!onBreak && clockIns.length === 0) return null;

  // Breaks count from the start of this shift's rota, so yesterday's never eat today's.
  const shiftFrom = allowance.shiftStart ? ms(allowance.shiftStart) : -Infinity;
  let total = 0;
  let breaks = 0;
  let openSince: number | null = null;
  for (const p of cur.filter((x) => ms(x.punched_at) >= shiftFrom || x === lastBreak)) {
    if (p.kind === "break_start") { openSince = ms(p.punched_at); breaks++; }
    else if (p.kind === "break_end" && openSince !== null) { total += ms(p.punched_at) - openSince; openSince = null; }
  }
  const breakMs = onBreak && openSince !== null ? Math.max(0, now.getTime() - openSince) : 0;
  total += breakMs;
  const breakMin = Math.floor(breakMs / 60000);
  const breakTotalMin = Math.floor(total / 60000);
  const last = cur[cur.length - 1];
  return {
    employee_id: last.employee_id,
    state: onBreak ? "break" : "in",
    since: onBreak ? lastBreak.punched_at : last.punched_at,
    clockedInAt: clockIns.length ? clockIns[clockIns.length - 1].punched_at : null,
    breakMin,
    breakTotalMin,
    breaks,
    allowanceMin: allowance.allowanceMin,
    remainingMin: allowance.allowanceMin - breakTotalMin,
    // Over only past the allowance plus 5 min per break taken (`breakRule`).
    overLimit: isOverBreakLimit(breakTotalMin, allowance.allowanceMin, breaks),
  };
}

/** Everybody with a shift open now, the ones over their break limit first. */
export function whoIsInNow(punches: readonly Punch[], now: Date, allowanceOf: (employeeId: string) => Allowance): PersonNow[] {
  const byPerson = new Map<string, Punch[]>();
  for (const p of punches) byPerson.set(p.employee_id, [...(byPerson.get(p.employee_id) ?? []), p]);
  const out: PersonNow[] = [];
  for (const list of byPerson.values()) {
    const n = personNow(list, now, allowanceOf(list[0].employee_id));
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
