/**
 * What finance is handed at the end of a pay period.
 *
 * The factory keeps overtime in two places and they do not agree. `attendance_days`
 * holds what the clocks recorded; `overtime_entries` holds what the office keyed in
 * from the payroll spreadsheet. On the period this was written the two read 404 hours
 * and 604 hours — a two-hundred-hour disagreement that nobody had reconciled.
 *
 * So this does not add them. It reports both and the gap between them, because a
 * single merged figure would pay one of two numbers without saying which, and hide
 * the fact that there was ever a choice. The delta is the thing to settle before
 * anybody is paid, not overtime to pay.
 *
 * A BALANCE IS NOT OVERTIME, and this file used to treat them as the same number.
 *
 * The contract is a four-day week: twelve hours a day less an hour of unpaid break,
 * so forty-four. Hours are not settled week by week. Somebody who works forty one
 * week and fifty-two the next has not earned eight hours of overtime — the second
 * week is paying back the first, and they are level. Overtime is only what is left
 * over once the shortfall is covered.
 *
 * THE PERIOD IS WHAT IS PAID. Overtime is the part of THIS period's balance above
 * zero, and hours deducted are the part of it below. What somebody carried in from
 * before does not add to either.
 *
 * This file said the opposite until 06/09, and both readings have been built. Carrying
 * the bank into the payment was the earlier instruction and it is not the one in force;
 * settling each period on its own is. Reverting between the two is not a refactor, so
 * the version in force is named here rather than left to be inferred from the code.
 *
 * What broke it was that NOTHING EVER CLEARED THE BANK. `overtime_entries` has never
 * been keyed for a single period, so no close ever settled one, and `opening + period`
 * simply re-paid every earlier period inside the current one. On the August 2026 close
 * the Weekend crew read 1195.55 h of overtime against the 515.23 h the period itself
 * accrued: June's and July's hours arriving a second time, on the document somebody is
 * paid from. A bank only works if being paid empties it, and there is no record here
 * that anybody was.
 *
 * The bank is still COUNTED and still SHOWN — opening, period and closing sit side by
 * side on every row. It is the history, which is worth reading: somebody paid five
 * hours this period may still be fifty down since June. It is no longer arithmetic on
 * the pay.
 *
 * Periods are not all four weeks. 07/09 to 11/10 is thirty-five days, and any rule
 * that assumes twenty-eight will drift a week from that date on.
 */

import { expectedShifts } from "@/lib/shiftBalance";
import { absenceKind, splitAbsences } from "@/lib/absenceKind";

export interface ClosePersonInput {
  employeeId: string;
  name: string;
  /**
   * The number on the badge (`employees.employee_ref`), when one is on file.
   *
   * Two people share a name in this factory more often than a payroll clerk would
   * like, and the name is the only thing the sheet used to print. The id keeps the
   * rows apart on screen; this is what keeps them apart on paper.
   */
  employeeRef?: string | null;
  /** The office's note for this employee and pay period. Never used in payroll arithmetic. */
  comment?: string | null;
  /**
   * Where the headcount board places them (`employees.headcount_area_id`) — a line,
   * or a support area such as Hygiene or Stores. The screens call it "Line".
   */
  lineId?: string | null;
  /** That area's name, switched-off areas included. Null when none is on file. */
  lineName?: string | null;
  department: string | null;
  /**
   * The board this person is drawn on — "Day", "Night", or null when their crew is not
   * recorded.
   *
   * The crew, not the shift of any one allocation. A pay period is a range of days and
   * a person belongs to one crew across it, so this groups cleanly: Day and Night are
   * disjoint, and the two subtotals add up to the whole without counting anybody twice.
   */
  shift: string | null;
  /**
   * The day they left the company (`employees.left_on`), when they left inside or after
   * this period. Null for people still on the books.
   *
   * A leaver is still paid for the days they worked, so they stay in the close; this is
   * what lets the sheet say so, and what stops the rota charging them with shifts after
   * they had gone.
   */
  leftOn?: string | null;
  /**
   * The day they started (`employees.started_on`), when it falls inside this period.
   * Null for people who were already here when it opened.
   *
   * A new starter was due nothing before their first day, and this is what lets the
   * sheet say why their row covers only part of the period.
   */
  startedOn?: string | null;
  /**
   * Signed minutes carried in from every day before this period — the hour bank as it
   * stood when the period opened.
   *
   * Null means nothing was ever clocked before it: a new starter, or an import that
   * does not reach back that far. Treated as zero in the arithmetic and kept distinct
   * so the screen can say the history is missing rather than settled.
   */
  openingBalanceMin: number | null;
  /** Signed minutes from the clocks within the period. */
  clockedBalanceMin: number | null;
  /** Hours keyed in by the office for this period. */
  payrollOtHours: number | null;
  /** Day counts by absence reason, however the source spelled it. */
  absences: Record<string, number>;
  daysPresent: number;
  /**
   * Hours of a rostered shift somebody came in for and was not there for — the part
   * before a late arrival, the part after an early finish, or both on the same day.
   *
   * Its own figure, never folded into the balance. The balance comes from the clocks
   * and this comes from the board, and adding a board figure to a clocked one would
   * count the same missing hours twice the moment TimeMoto is imported. Until then the
   * board is the only record that Elias Soares went home at eight, so it is reported —
   * as unpaid hours, which is what they are.
   */
  partDayHours: number;
  /**
   * Hours the clocks took off for sickness days in the period, as a positive number.
   * TimeMoto credits one hour of a sick day and leaves the rest short — a 12-hour shift
   * reads −11 — so this is what the days in the "Sick" column cost in hours.
   */
  sickHours?: number;
  /** The same for unpaid leave: 11 of a 12-hour shift, 7 of an 8-hour one. */
  unpaidHours?: number;
  /**
   * Every short hour in the period, added up day by day: sickness, unpaid leave and
   * days somebody worked less than the rota. Not netted against the days over, which is
   * the difference from "Deducted".
   */
  negativeHours?: number;

  /* ---- The board's answer, carried in the same row as the clocks' answer ----
   *
   * These were a second table underneath, over the same period and the same people,
   * and reading one person meant finding their name twice. They are columns now.
   *
   * STILL NEVER ADDED to the hours. Somebody who works every shift and goes home at
   * two is level here and short there; the two answer "did they turn up" and "how long
   * were they here", and a merged figure would hide which one it came from. Side by
   * side is what that has always meant — it just did not need to be two tables.
   */
  /** The rota's name, for reading a balance against the right expectation. */
  patternName: string | null;
  /** ISO weekdays the rota covers. Null when none is on file. */
  patternDays: number[] | null;
  /** Shifts marked assigned or overtime on the board. */
  shiftsWorked: number;
  /** Booked holiday, which is the only thing that reduces what was owed. */
  shiftsHoliday: number;
  /**
   * The days of the period somebody filled the board in for this person's shift.
   *
   * Not a boolean. It WAS one — "was this board planned at all" — and one planned day
   * was enough to make the whole period count. The Night board holds thirty names on
   * 07/08 and nothing on the other twenty-seven days of the period, so a single flag
   * turned all forty-eight of that crew from excluded into a full period short.
   *
   * Per day, a day the board was never planned cannot be a day somebody failed to turn
   * up. Null means the caller does not know, and every rostered day counts.
   */
  plannedDates: ReadonlySet<string> | null;
}

export interface ClosePerson extends ClosePersonInput {
  /** Shifts the rota called for, less booked holiday. Null when no rota is on file. */
  shiftsDue: number | null;
  /** worked − due. Positive is shifts over the rota; negative is shifts short. */
  shiftBalance: number | null;
  /**
   * Signed hours over the period: what they worked less what they were due. Not
   * overtime — a week under covers a week over inside the same period, and this can
   * come out negative.
   */
  clockedOtHours: number | null;
  /** The bank as it stood when the period opened. */
  openingHours: number;
  /**
   * opening + period: the bank as it stands at the close, and what carries forward.
   *
   * History, not pay. Nothing is settled against it — see the note at the top of the
   * file about the period the Weekend crew was paid June's hours in twice.
   */
  closingHours: number | null;
  /** The part of THIS PERIOD's balance above zero — the hours paid as overtime. */
  overtimeHours: number | null;
  /** The part of this period's balance below zero, as a positive number: hours deducted. */
  owedHours: number | null;
  /** payroll − overtime earned. Positive means payroll is claiming more than the clocks support. */
  deltaHours: number | null;
  sick: number;
  holiday: number;
  unpaid: number;
  otherAbsence: number;
}

// The fold from "Vacation" and "Unpaid Leave" to one vocabulary used to live here as
// three regexes. It moved to `absenceKind` when Time & Attendance needed the same
// question answered, because two copies of it would eventually answer differently.

export const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * `from` and `to` bound the period, which the shift side needs and the hours side does
 * not: hours arrive already summed, shifts have to be counted off a calendar.
 */
/**
 * Whether an employee record belongs in the close for a period starting `from`.
 *
 * Everybody still on the books, and everybody who left on or after the period's first
 * day — they worked part of it and are owed for it. Reading active people only is how
 * a leaver like Nelson Junior (two days worked, left 07/12) dropped off the sheet
 * finance pays from. Someone marked as left with no date is kept out, as before: there
 * is no way to say whether the period touched them.
 */
export function inClosePeriod(
  e: { active?: boolean | null; left_on?: string | null; started_on?: string | null },
  from: string,
  to?: string,
): boolean {
  // Somebody who starts after the period ends was not here for any of it.
  if (to && e.started_on && e.started_on > to) return false;
  // Only an explicit `false` marks a leaver; the query already asked for the rest.
  if (e.active !== false) return true;
  return !!e.left_on && e.left_on >= from;
}

/** The people in a close who left the company, ordered by the day they left. */
export function closeLeavers<T extends { leftOn?: string | null; name: string }>(rows: T[]): T[] {
  return rows
    .filter((r) => !!r.leftOn)
    .sort((a, b) => (a.leftOn! < b.leftOn! ? -1 : a.leftOn! > b.leftOn! ? 1 : a.name.localeCompare(b.name)));
}

/** The people in a close who started during it, ordered by their first day. */
export function closeStarters<T extends { startedOn?: string | null; name: string }>(rows: T[]): T[] {
  return rows
    .filter((r) => !!r.startedOn)
    .sort((a, b) => (a.startedOn! < b.startedOn! ? -1 : a.startedOn! > b.startedOn! ? 1 : a.name.localeCompare(b.name)));
}

/** "2026-12-07" → "07/12/2026". */
export function ukDate(iso: string): string {
  return iso.split("-").reverse().join("/");
}

export function buildClose(rows: ClosePersonInput[], from: string, to: string): ClosePerson[] {
  return rows
    .map((r) => {
      // Summing the period's days is what makes a surplus cover a shortfall: forty
      // hours in week one and fifty-two in week two is ninety-two against an
      // eighty-eight hour contract, so four hours of overtime and not twelve.
      const clockedOtHours = r.clockedBalanceMin == null ? null : round2(r.clockedBalanceMin / 60);
      const openingHours = round2((r.openingBalanceMin ?? 0) / 60);

      // The bank at the close. Reported, never paid from: it is the running history,
      // and adding it to what is owed for THIS period pays June's hours again in
      // August because nothing ever emptied it.
      const closingHours = clockedOtHours == null ? null : round2(openingHours + clockedOtHours);

      // What the period earned, and what the period ended short. Both off the period's
      // own balance — sixteen hours down before it opened and twelve up inside it is
      // twelve hours to pay, and the shortfall stays with the period it happened in.
      const overtimeHours = clockedOtHours == null ? null : Math.max(0, clockedOtHours);
      const owedHours = clockedOtHours == null ? null : Math.max(0, round2(-clockedOtHours));

      // A missing figure is not a zero. If one side never reported, there is no gap
      // to state — saying "0" would read as "the two agree", which is the one thing
      // it does not mean.
      //
      // Compared against overtime earned in the period, not against the balance and
      // not against the bank. Somebody sitting at minus four has earned nothing, and
      // measuring a payroll claim against −4 would report a four-hour agreement that
      // does not exist.
      const deltaHours =
        overtimeHours == null || r.payrollOtHours == null
          ? null
          : round2(r.payrollOtHours - overtimeHours);

      const { sick, holiday, unpaid, other: otherAbsence } = splitAbsences(r.absences);
      // The board's side of the same period. Borrowed from `shiftBalance` rather than
      // rewritten, so there is one definition of "shifts due" — including the rule that
      // only holiday reduces it, and that it never goes below zero when a rota changed
      // mid-period.
      // A leaver was due nothing after the day they left: the rota stops there.
      const dueTo = r.leftOn && r.leftOn < to ? r.leftOn : to;
      // And a new starter was due nothing before their first day.
      const dueFrom = r.startedOn && r.startedOn > from ? r.startedOn : from;
      const expected = dueTo < dueFrom ? 0 : expectedShifts(r.patternDays, dueFrom, dueTo, r.plannedDates);
      const shiftsDue = expected == null ? null : Math.max(0, expected - r.shiftsHoliday);
      const shiftBalance = shiftsDue == null ? null : r.shiftsWorked - shiftsDue;

      return {
        ...r, clockedOtHours, openingHours, closingHours, overtimeHours, owedHours,
        deltaHours, sick, holiday, unpaid, otherAbsence, shiftsDue, shiftBalance,
      };
    })
    .sort((a, b) => Math.abs(b.deltaHours ?? -1) - Math.abs(a.deltaHours ?? -1) || a.name.localeCompare(b.name));
}

/**
 * The crew somebody belongs to, when the record does not say which.
 *
 * A sentinel rather than a filtered-out null: a person with no crew on file is still
 * paid, and a filter with no bucket for them would drop them from every view but
 * "all". Silent omission from the document finance pays from is the one failure this
 * file exists to prevent.
 */
export const NO_CREW = "__none__";

/**
 * The five crews, in the order the factory reads them: the two that run the lines all
 * week, then the Fri–Mon crew, then the warehouse.
 *
 * This is the CREW, not the board. `boardShiftFor` folds these onto the two wall
 * charts that are actually planned — right for the board, wrong here. A pay period is
 * not a wall chart, and folding Weekend into Day put forty people into a subtotal of
 * seventy-seven with no way to ask for them separately.
 */
const KNOWN_CREWS = ["Day", "Night", "Weekend", "Warehouse Day", "Warehouse Weekend"];

/**
 * The crews these rows actually hold, in a stable order.
 *
 * Derived, not hardcoded: a crew added to `employees` next month appears in the filter
 * without anybody editing this list, and a crew nobody is on does not offer an empty
 * view. Unknown crews sort in after the known ones so a typo in `shift_group` shows up
 * rather than hiding.
 */
export function closeCrews(rows: ClosePerson[]): string[] {
  const seen = new Set(rows.map((r) => r.shift ?? NO_CREW));
  return [
    ...KNOWN_CREWS.filter((c) => seen.has(c)),
    ...[...seen].filter((c) => c !== NO_CREW && !KNOWN_CREWS.includes(c)).sort(),
    ...(seen.has(NO_CREW) ? [NO_CREW] : []),
  ];
}

/** One crew's rows. The crews are disjoint, so the subtotals add up to the whole. */
export function filterByCrew(rows: ClosePerson[], crew: string): ClosePerson[] {
  return rows.filter((r) => (r.shift ?? NO_CREW) === crew);
}

/**
 * The crew rows the printed summary lists above its total.
 *
 * Only for the whole picture. With a crew chosen, the sheet is about that crew and
 * the total row already is it: "Production · Weekend" printed with Day, Night and
 * Warehouse lines above it put four crews nobody asked for on the page, and read as
 * though the register below covered them too. One crew alone would only repeat the
 * total.
 */
export function summaryCrewRows<T extends { shift: string }>(byCrew: T[], crew: string): T[] {
  if (crew !== "all") return [];
  return byCrew.length > 1 ? byCrew : [];
}

/** What a crew is called on screen. Only the sentinel needs saying out loud. */
export function crewLabel(crew: string): string {
  return crew === NO_CREW ? "No crew recorded" : crew;
}

/**
 * The department somebody works in, when the record does not say which.
 *
 * The same reasoning as `NO_CREW`, and needed for the same reason: eight active
 * records carry an empty string in `department`. A filter with no bucket for them
 * would drop eight paid people out of every view but "all".
 */
export const NO_DEPARTMENT = "__no_department__";

/** Blank, whitespace and null are the same fact: nobody wrote a department down. */
const departmentOf = (r: ClosePerson) => (r.department ?? "").trim() || NO_DEPARTMENT;

/**
 * The departments these rows hold, alphabetically, with the unrecorded bucket last.
 *
 * Derived rather than listed, because `employees.department` is free text and has
 * already carried "Prodcution" on twenty-eight records. A hardcoded set would have
 * silently dropped those people from every department view; derived, the typo appears
 * as a line of its own and gets fixed.
 */
export function closeDepartments(rows: ClosePerson[]): string[] {
  const seen = new Set(rows.map(departmentOf));
  return [
    ...[...seen].filter((d) => d !== NO_DEPARTMENT).sort((a, b) => a.localeCompare(b)),
    ...(seen.has(NO_DEPARTMENT) ? [NO_DEPARTMENT] : []),
  ];
}

/** What a department is called on screen. Only the sentinel needs saying out loud. */
export function departmentLabel(department: string): string {
  return department === NO_DEPARTMENT ? "No department recorded" : department;
}

/**
 * A department filter as the page holds it: one name, "all", or a set of names.
 *
 * A set because the question is not always one department: "Hygiene and Lab" is one
 * question, asked by whoever signs off the support staff, and answering it took two
 * exports added up by hand. An empty set means nothing was ticked, which is the same
 * as not asking — never a close of nobody.
 */
export type DepartmentFilter = string | readonly string[];

/** Whether a department passes the filter. "all" and an empty set let everybody in. */
export function inDepartments(department: string, filter: DepartmentFilter): boolean {
  if (typeof filter === "string") return filter === "all" || department === filter;
  return filter.length === 0 || filter.includes(department);
}

/**
 * The rows a reader asked for: one crew, one or more departments, or the pair.
 *
 * The pair is the point. "Production weekend" is not a crew — the Weekend crew is
 * forty people and only thirty-one of them are on the lines, the rest being Hygiene,
 * Lab and Office working the same days. Crew alone answered a question about
 * thirty-one people with a subtotal of forty.
 *
 * Composed rather than welded into a "Production Weekend" crew entry: the same two
 * selects also answer Production Night and Hygiene Weekend, which nobody would have
 * thought to hardcode.
 *
 * "all" on either side means that side was not asked about, so the rows come back
 * untouched — never an empty view because a filter was left at its default.
 */
export function filterClose(
  rows: ClosePerson[],
  { crew, department, line = [] }: {
    crew: string; department: DepartmentFilter; line?: readonly string[];
  },
): ClosePerson[] {
  return rows.filter(
    (r) => (crew === "all" || (r.shift ?? NO_CREW) === crew)
      && inDepartments(departmentOf(r), department)
      && (line.length === 0 || line.includes(r.lineId ?? NO_LINE)),
  );
}

/**
 * The line somebody is placed on, when the record does not say which.
 *
 * Same reasoning as `NO_CREW`: a person with no line on file is still paid, and a
 * line filter with no bucket for them would drop them from every view but "all".
 */
export const NO_LINE = "__no_line__";

export interface CloseLineOption {
  /** The area's id, or `NO_LINE`. Keyed on the id: two areas may share a name. */
  id: string;
  label: string;
  /** People in the close placed on it. Zero is kept, and said, rather than hidden. */
  people: number;
  /** Switched off on the board, but still holding somebody in this period. */
  inactive: boolean;
}

/**
 * Every line the board knows, in the board's order, each with its head count.
 *
 * Read from `headcount_areas`, never written down here: the factory adds and retires
 * lines from the board, and a list kept in code would quietly lose whoever sat on the
 * newest one. A line with nobody on it stays in the list with a zero, because "nobody
 * on L7 this period" is an answer and an absent entry is not. A switched-off line is
 * left out unless somebody in the close is still placed on it — dropping it then
 * would drop them.
 */
export function closeLineOptions(
  rows: ClosePerson[],
  areas: ReadonlyArray<{ id: string; name: string; active: boolean; sort_order: number }>,
): CloseLineOption[] {
  const count = new Map<string, number>();
  for (const r of rows) {
    const k = r.lineId ?? NO_LINE;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const known = new Set(areas.map((a) => a.id));
  const out: CloseLineOption[] = [...areas]
    .filter((a) => a.active || count.has(a.id))
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((a) => ({ id: a.id, label: a.name, people: count.get(a.id) ?? 0, inactive: !a.active }));
  // An id the areas table no longer holds: still somebody's line, so still a choice.
  for (const [id, n] of count) {
    if (id !== NO_LINE && !known.has(id)) {
      out.push({ id, label: "Line no longer on file", people: n, inactive: true });
    }
  }
  if (count.has(NO_LINE)) {
    out.push({ id: NO_LINE, label: "No line recorded", people: count.get(NO_LINE)!, inactive: false });
  }
  return out;
}

/** Lower case, accents off, spaces collapsed: "João  Gonçalves" finds "joao goncalves". */
const fold = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * The rows a search for one person returns.
 *
 * By name, by the badge number, or by the start of the record's own id (eight characters
 * or more) — every word typed has to appear in one of them, in any order, so "silva ana"
 * finds Ana Silva. The rows stay keyed on `employeeId` throughout: two Ana Silvas are two rows, both returned, never
 * one row with both people's hours.
 *
 * An empty search is no search, and the rows come back untouched.
 */
export function searchClose(rows: ClosePerson[], query: string): ClosePerson[] {
  const words = fold(query).split(" ").filter(Boolean);
  if (words.length === 0) return rows;
  return rows.filter((r) => {
    const hay = fold(`${r.name} ${r.employeeRef ?? ""}`);
    const id = r.employeeId.toLowerCase();
    // The id only by its start, and only from eight characters: it is hex, so "42" or
    // "ab" sits inside most ids and would bring strangers into the totals and the sheet.
    return words.every((w) => hay.includes(w) || (w.length >= 8 && id.startsWith(w)));
  });
}

export interface CloseTotals {
  people: number;
  /** Signed hours accrued in the period. Can be negative; not overtime. */
  clockedOtHours: number;
  /** Hours paid as overtime: everybody's period balance above zero, summed. */
  overtimeHours: number;
  /** Hours deducted from pay, across everybody who ended the period behind. */
  owedHours: number;
  payrollOtHours: number;
  deltaHours: number;
  sick: number;
  holiday: number;
  unpaid: number;
  /** Unpaid hours from days somebody came in for and left part-way through. */
  partDayHours: number;
  /** Shifts worked above the rota, summed over everybody above it. */
  overtimeShifts: number;
  /** Shifts short, as a positive number, counted only over days the board was planned. */
  deficitShifts: number;
  /** People whose board was not filled in on a single day of the period. */
  onUnplannedBoard: number;
  /** People where one side reported and the other did not. */
  unreconciled: number;
  /** Nobody has a payroll figure at all — the whole side of the reconciliation is missing. */
  payrollEmpty: boolean;
}

export function closeTotals(rows: ClosePerson[]): CloseTotals {
  const sum = (f: (r: ClosePerson) => number | null) =>
    round2(rows.reduce((a, r) => a + (f(r) ?? 0), 0));
  return {
    people: rows.length,
    clockedOtHours: sum((r) => r.clockedOtHours),
    // Summed per person, never netted across people. One person's shortfall does not
    // cancel another's overtime — they are paid separately and owe separately. And
    // per PERIOD, never against the bank: see the note at the top of this file.
    overtimeHours: sum((r) => r.overtimeHours),
    partDayHours: sum((r) => r.partDayHours),
    overtimeShifts: rows.reduce((n, r) => n + Math.max(0, r.shiftBalance ?? 0), 0),
    // A board nobody filled in produces a shortfall for everybody on it. That is a
    // fact about the board, so it is kept out of the deficit rather than counted as
    // forty-eight people's absence.
    deficitShifts: rows.reduce((n, r) => n + Math.max(0, -(r.shiftBalance ?? 0)), 0),
    // People with a rota whose board covers none of the days that rota called for.
    //
    // Their shifts due is zero, so they cannot show a deficit — which is correct and
    // also silent. Forty-eight night-crew people reading a clean zero is not the same
    // as forty-eight people who worked their rota, and the close has to say which. It
    // is a gap in the record, and a gap that looks like agreement is the worst kind.
    onUnplannedBoard: rows.filter((r) => r.patternDays?.length && r.shiftsDue === 0).length,
    owedHours: sum((r) => r.owedHours),
    payrollOtHours: sum((r) => r.payrollOtHours),
    deltaHours: sum((r) => r.deltaHours),
    sick: rows.reduce((a, r) => a + r.sick, 0),
    holiday: rows.reduce((a, r) => a + r.holiday, 0),
    unpaid: rows.reduce((a, r) => a + r.unpaid, 0),
    unreconciled: rows.filter(
      (r) => (r.clockedOtHours == null) !== (r.payrollOtHours == null),
    ).length,
    // A delta of zero across everybody is either perfect agreement or an empty
    // column, and those are opposite facts. On 04/08 not one payroll figure had been
    // keyed, so every delta was null, the sum read 0.00 and the card said "Gap to
    // settle: 0.00 h" — which reads as reconciled and is the most dangerous thing
    // this screen could say to somebody about to pay.
    payrollEmpty: rows.length > 0 && rows.every((r) => r.payrollOtHours == null),
  };
}

/** The rows finance receives, in the order the columns are read. */
export function closeToCsvRows(rows: ClosePerson[]): (string | number)[][] {
  return rows.map((r) => [
    r.name,
    r.shift ?? "",
    r.department ?? "",
    r.patternName ?? "",
    r.shiftsDue ?? "",
    r.shiftsWorked,
    r.shiftBalance ?? "",
    r.openingHours,
    r.clockedOtHours ?? "",
    r.closingHours ?? "",
    r.overtimeHours ?? "",
    r.owedHours ?? "",
    r.payrollOtHours ?? "",
    r.deltaHours ?? "",
    r.daysPresent,
    r.sick,
    r.holiday,
    r.unpaid,
    r.otherAbsence,
    r.partDayHours,
    // Appended, not inserted: whatever reads this file by position keeps reading the
    // same twenty columns it always has.
    r.employeeRef ?? "",
    r.lineName ?? "",
    r.comment ?? "",
    r.leftOn ? ukDate(r.leftOn) : "",
    r.startedOn ? ukDate(r.startedOn) : "",
    r.sickHours ?? 0,
    r.unpaidHours ?? 0,
    r.negativeHours ?? 0,
  ]);
}

export const CLOSE_HEADERS = [
  "Employee", "Shift", "Department", "Rota",
  "Shifts due", "Shifts worked", "Shifts +/−",
  "Opening bank (h)", "Period balance (h)", "Closing bank (h)",
  "Overtime paid (h)", "Hours owed (h)",
  "Payroll OT (h)", "Delta (h)",
  "Days present", "Sick", "Holiday", "Unpaid", "Other absence", "Part day (h)",
  "Employee no.", "Line", "Comments", "Left on", "Started on",
  "Sick (h)", "Unpaid (h)", "Negative (h)",
];

/** Days present and days away, per employee. */
export interface DaysCounted {
  daysPresent: number;
  /** Day counts by absence reason, however the source spelled it. */
  absences: Record<string, number>;
}

/**
 * The two records of who was here, counted once each rather than added together.
 *
 * `attendance_days` is what the clocks measured and `employee_attendance` is what
 * somebody marked by hand. They are not two halves of the record - they are two
 * accounts of the SAME day, and the close read both and summed them. On the rows on
 * file that is 1072 days counted twice as present and 145 counted twice as an absence,
 * across eighty-two people, on the document finance pays from.
 *
 * Neither can simply be dropped. The clocks reach back only as far as the last TimeMoto
 * import and cover a quarter of the factory; the marks are the only record for
 * everybody else. So the day is the key: the clocks answer for a day they recorded, and
 * the mark answers for a day they did not.
 *
 * WHERE THE TWO DISAGREE THE CLOCKS WIN - thirty-two days are marked present by hand
 * and carry an absence from the clocks. A measurement and a recollection cannot both be
 * counted, which is exactly what adding them did; one of them has to be the answer, and
 * it is not the recollection.
 */
/**
 * The short hours in a period, per person: all of them, and those of sickness and
 * unpaid leave days on their own.
 *
 * Read off each day's clocked balance. Positive days are left out, so this is the gross
 * shortfall and not the net balance — a person 11 hours down on a sick day and 4 up on
 * Saturday is 11 negative hours here and 7 deducted in the close.
 */
export function negativeHoursByPerson(
  clocked: ReadonlyArray<{ employee_id: string; balance_minutes: number | null; absence_name: string | null }>,
): Map<string, { sickHours: number; unpaidHours: number; negativeHours: number }> {
  const out = new Map<string, { sickHours: number; unpaidHours: number; negativeHours: number }>();
  for (const d of clocked) {
    const b = d.balance_minutes ?? 0;
    if (b >= 0) continue;
    const h = -b / 60;
    const c = out.get(d.employee_id) ?? { sickHours: 0, unpaidHours: 0, negativeHours: 0 };
    c.negativeHours += h;
    if (d.absence_name) {
      const kind = absenceKind(d.absence_name);
      if (kind === "sick") c.sickHours += h;
      else if (kind === "unpaid") c.unpaidHours += h;
    }
    out.set(d.employee_id, c);
  }
  for (const c of out.values()) {
    c.sickHours = round2(c.sickHours);
    c.unpaidHours = round2(c.unpaidHours);
    c.negativeHours = round2(c.negativeHours);
  }
  return out;
}

export function countDaysAway(
  clocked: ReadonlyArray<{
    employee_id: string; on_date: string;
    worked_minutes: number | null; absence_name: string | null;
  }>,
  manual: ReadonlyArray<{ employee_id: string; on_date: string; status: string | null }>,
): Map<string, DaysCounted> {
  const counted = new Map<string, DaysCounted>();
  const of = (id: string) => {
    let c = counted.get(id);
    if (!c) counted.set(id, (c = { daysPresent: 0, absences: {} }));
    return c;
  };

  // A row with no date cannot be put on a day, so it cannot be counted as one. The
  // page once read the marks without `on_date`: every key came out "<id> undefined",
  // no mark ever matched a clocked day, and a Fri–Mon person read 44 days present in
  // a 35-day period. Refused here, so a missing column shows as zero rather than as
  // days counted twice.
  const keyOf = (id: string, onDate: string | null | undefined) =>
    (onDate ? `${id} ${onDate}` : null);

  // One verdict per person per day from each source. Two clock rows for the same day
  // are one day, not two: the absence wins if either carries one, otherwise worked
  // minutes on either make it a day present.
  const clockedDays = new Map<string, { id: string; absence: string | null; worked: boolean }>();
  for (const d of clocked) {
    const key = keyOf(d.employee_id, d.on_date);
    if (!key) continue;
    const day = clockedDays.get(key) ?? { id: d.employee_id, absence: null, worked: false };
    day.absence ??= d.absence_name || null;
    day.worked ||= (d.worked_minutes ?? 0) > 0;
    clockedDays.set(key, day);
  }
  for (const day of clockedDays.values()) {
    const c = of(day.id);
    if (day.absence) c.absences[day.absence] = (c.absences[day.absence] ?? 0) + 1;
    else if (day.worked) c.daysPresent += 1;
  }

  const markedDays = new Set<string>();
  for (const a of manual) {
    if (!a.status) continue;
    const key = keyOf(a.employee_id, a.on_date);
    if (!key || clockedDays.has(key) || markedDays.has(key)) continue;
    markedDays.add(key);
    const c = of(a.employee_id);
    if (a.status === "present") c.daysPresent += 1;
    else c.absences[a.status] = (c.absences[a.status] ?? 0) + 1;
  }

  return counted;
}

export interface PeriodLike { id: string; name: string; start_date: string; end_date: string }

/**
 * Qual periodo o fecho abre, e se teve de recuar.
 *
 * Isto era uma linha dentro do ecra: `periods.find(cobre hoje) ?? periods[0] ?? null`.
 * A lista vem ordenada por `start_date` DESCENDENTE, logo `periods[0]` e o periodo
 * MAIS FUTURO que existe — hoje seria Janeiro de 2028. Quando nenhum periodo cobria
 * hoje, o ecra de folha abria dois anos a frente, a mostrar zeros, sem dizer nada. E
 * zeros num fecho leem-se como periodo tranquilo, nao como periodo errado.
 *
 * Nao e hipotetico: **84 dias de 2026 nao estao em periodo nenhum** — um buraco de 28
 * dias entre 12/01 e 08/02, e um de 56 entre 13/04 e 07/06.
 *
 * Continua a recuar, porque um ecra em branco nao ajuda ninguem, mas para o ultimo
 * periodo que ja COMECOU, e devolve `isFallback` para que o ecra o possa dizer.
 */
export function pickClosePeriod(
  periods: ReadonlyArray<PeriodLike>,
  today: string,
  chosenId?: string,
): { period: PeriodLike | null; isFallback: boolean } {
  if (chosenId) {
    return { period: periods.find((p) => p.id === chosenId) ?? null, isFallback: false };
  }
  const covering = periods.find((p) => p.start_date <= today && p.end_date >= today);
  if (covering) return { period: covering, isFallback: false };
  // Descendente, por isso o primeiro que ja comecou e o mais recente.
  const started = periods.find((p) => p.start_date <= today) ?? null;
  return { period: started, isFallback: !!started };
}
