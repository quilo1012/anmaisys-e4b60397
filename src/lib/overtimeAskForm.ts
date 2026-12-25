import { windowMinutes } from "@/lib/overtimeShifts";
import { UK_BANK_HOLIDAYS } from "@/lib/ukBankHolidays";

/**
 * Regras do formulário "New overtime ask", fora do componente para poderem ser testadas.
 *
 * Antes, "People needed" aceitava 99999 e o texto de ajuda dizia "The first -5 to say
 * yes are booked" enquanto o erro só aparecia num toast. Aqui o número é lido uma vez,
 * com um teto, e a ajuda só fala de um número que é válido.
 */

/** Mais do que isto num só pedido é engano de digitação; quem precisa de mais divide o pedido. */
export const MAX_OVERTIME_HEADCOUNT = 50;

export type Headcount = { value: number | null; error: string | null };

/** Vazio = sem limite (todos os que dizem sim, BLOCO 102). Senão, um inteiro de 1 a 50. */
export function parseHeadcount(raw: string): Headcount {
  const s = raw.trim();
  if (s === "") return { value: null, error: null };
  if (!/^\d+$/.test(s)) return { value: null, error: "Use a whole number, or leave it empty." };
  const n = Number(s);
  if (n < 1) return { value: null, error: "Must be at least 1, or leave it empty." };
  if (n > MAX_OVERTIME_HEADCOUNT) {
    return { value: null, error: `At most ${MAX_OVERTIME_HEADCOUNT} per ask. Split it into more asks if you need more people.` };
  }
  return { value: n, error: null };
}

/** O texto por baixo do campo. Nunca repete um número inválido. */
export function headcountHint(raw: string): string {
  const { value } = parseHeadcount(raw);
  if (value != null) return `The first ${value} to say yes ${value === 1 ? "is" : "are"} booked; anyone after goes on the reserve list.`;
  return "Empty: everyone who says yes is booked, and you get an alert for each.";
}

/**
 * Horas que os pedidos podem gerar, no máximo: pedidos × pessoas × duração da janela.
 * `null` quando não há número de pessoas — aí não há teto, e o ecrã diz isso.
 */
export function plannedHoursCeiling(asks: number, headcount: number | null, startsAt: string, endsAt: string): number | null {
  if (headcount == null) return null;
  return Math.round((asks * headcount * windowMinutes(startsAt, endsAt)) / 60 * 10) / 10;
}

/* ------------------------------------------------------------------------------------------
 * The dialog's windows, dates and plan. Shared by the dialog and its tests.
 * ---------------------------------------------------------------------------------------- */

export const OVERTIME_LENGTHS = [8, 12] as const;
export type OvertimeLength = (typeof OVERTIME_LENGTHS)[number];
export type AskWindow = { starts: string; ends: string };

/** 12 h: the two board shifts. 8 h: the same starts, eight hours long. */
export const SHIFT_HOURS: Record<"Day" | "Night", AskWindow> = {
  Day: { starts: "06:00", ends: "18:00" }, Night: { starts: "18:00", ends: "06:00" },
};
export const SHIFT_HOURS_8: Record<"Day" | "Night", AskWindow> = {
  Day: { starts: "06:00", ends: "14:00" }, Night: { starts: "18:00", ends: "02:00" },
};

const pad = (n: number) => String(n).padStart(2, "0");
/** Local calendar date, never toISOString (that is UTC and slips a day at night). */
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = parseDay(s); d.setDate(d.getDate() + n); return isoDay(d); };

/** Dates a supervisor picks in one go. Each becomes its own ask. */
export const MAX_ASK_DATES = 14;

export type QuickPick = "tomorrow" | "weekend" | "workweek";
/**
 * The quick choices under the calendar, from `today`:
 *   tomorrow  · the next day
 *   weekend   · the coming Saturday and Sunday (today's Sunday counts only if it is tomorrow)
 *   workweek  · the next five Monday–Friday days after today
 */
export function quickDates(pick: QuickPick, today: string): string[] {
  if (pick === "tomorrow") return [addDays(today, 1)];
  const out: string[] = [];
  if (pick === "weekend") {
    for (let i = 1; i <= 7; i++) {
      const d = addDays(today, i), dow = parseDay(d).getDay();
      if (dow === 6 || dow === 0) out.push(d);
      if (dow === 0) break;
    }
    return out;
  }
  for (let i = 1; out.length < 5; i++) {
    const d = addDays(today, i), dow = parseDay(d).getDay();
    if (dow !== 0 && dow !== 6) out.push(d);
  }
  return out;
}

/** The weeks of a month, Monday first; days outside the month are null. */
export function monthWeeks(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(isoDay(new Date(year, month, d)));
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export type PlanRow = {
  date: string;
  action: "publish" | "skip";
  /** Why a date is skipped: the same ask is already out, or the window has already begun. */
  reason: "duplicate" | "started" | null;
  /** Bank holiday name, shown so the holiday rate is not a surprise. */
  holiday: string | null;
};

type ExistingAsk = { id: string; on_date: string; starts_at: string; ends_at: string; department: string | null; status: string };

/**
 * What happens to each picked date, before anything is written. A duplicate is the same
 * window and department already asked on that date (`duplicateOf`, the rule the review
 * has always used). A window that has already begun today cannot be asked for.
 */
export function planAskDates(input: {
  dates: string[]; startsAt: string; endsAt: string; department: string | null;
  existing: ExistingAsk[]; now: Date;
  duplicateOf: (draft: { on_date: string; starts_at: string; ends_at: string; department: string | null }, existing: ExistingAsk[]) => string | null;
}): PlanRow[] {
  const { startsAt, endsAt, department, existing, now } = input;
  return Array.from(new Set(input.dates)).sort().map((date) => {
    const holiday = UK_BANK_HOLIDAYS[date] ?? null;
    const [h, m] = startsAt.split(":").map(Number);
    const start = parseDay(date); start.setHours(h || 0, m || 0, 0, 0);
    if (now >= start) return { date, action: "skip", reason: "started", holiday };
    if (input.duplicateOf({ on_date: date, starts_at: startsAt, ends_at: endsAt, department }, existing) !== null) {
      return { date, action: "skip", reason: "duplicate", holiday };
    }
    return { date, action: "publish", reason: null, holiday };
  });
}

/**
 * The phone alert each person gets for a new ask, word for word as the database writes it
 * (`overtime_request_notify`, supabase/migrations/20261018160000_a_yes_is_a_booking.sql):
 *   title  New overtime available
 *   body   Dy DD/MM · Day|Night · HH:MM–HH:MM [· department] [· need N]
 * Day is a start from 06:00 to 17:59, as the trigger decides it. The note is not in the
 * alert: people read it on the ask in My Overtime.
 */
export const ALERT_TITLE = "New overtime available";
export function alertBody(a: { date: string; startsAt: string; endsAt: string; department: string | null; headcount: number | null }): string {
  const d = parseDay(a.date);
  const dy = d.toLocaleDateString("en-GB", { weekday: "short" }).slice(0, 3);
  const h = Number(a.startsAt.slice(0, 2));
  return `${dy} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} · ${h >= 6 && h < 18 ? "Day" : "Night"} · ${a.startsAt.slice(0, 5)}–${a.endsAt.slice(0, 5)}`
    + (a.department ? ` · ${a.department}` : "")
    + (a.headcount != null ? ` · need ${a.headcount}` : "");
}

/** How far ahead the dialog looks for a day to open on. */
export const START_DAYS = 14;
export const startDays = (from: string): string[] => Array.from({ length: START_DAYS }, (_, i) => addDays(from, i));

/**
 * The day the dialog opens on: the first from `from` that can still be asked for this
 * window. The factory asks for most days, so tomorrow is often already taken. Null when
 * every day in reach is: the dialog then stays on `from` and says it is already published.
 */
export function firstFreeDay(input: Omit<Parameters<typeof planAskDates>[0], "dates"> & { from: string }): string | null {
  const { from, ...rest } = input;
  return planAskDates({ ...rest, dates: startDays(from) }).find((r) => r.action === "publish")?.date ?? null;
}
