/**
 * The one definition of the close's columns, and of the bands above them.
 *
 * The screen, the PDF and the Excel workbook all read this. They used not to: the
 * screen carried its own header markup and the exports would have carried theirs, and
 * three hand-written copies of an eighteen-column layout drift on the first change.
 *
 * THE BANDS ARE THE POINT, and the screen's were wrong. `colSpan` read 3 + 3 + 5 + 5,
 * which is sixteen columns over a table of eighteen. Everything after the tenth column
 * sat one band too far left, so PAYROLL OT AND Δ APPEARED UNDER "DAYS AWAY" — hours
 * labelled as days of absence, on the document somebody is paid from — and the last
 * two columns had no band at all.
 *
 * `partDayHours` gets a band of its own rather than being folded in with the clocked
 * hours. It is hours, so it does not belong over "Days away"; it comes from the BOARD
 * and not the clocks, so putting it under "Hours · from the clocks" would say the
 * factory has a clocked record of it, which is the whole reason it is reported
 * separately. Adding a board figure to a clocked one double-counts the same missing
 * hours the moment TimeMoto is imported.
 */

import { ukDate, type ClosePerson } from "@/lib/financeClose";

export type CloseBand = "who" | "shifts" | "clockedHours" | "daysAway" | "absenceHours" | "boardHours";

/** What each band is called above the column names. `null` for the naming columns. */
export const BAND_LABELS: Record<CloseBand, string | null> = {
  who: null,
  shifts: "Shifts · from the board",
  clockedHours: "Hours · from the clocks",
  daysAway: "Days away",
  absenceHours: "Hours away · from the clocks",
  boardHours: "Hours · from the board",
};

export interface CloseColumn {
  key: string;
  header: string;
  band: CloseBand;
  align: "left" | "right";
  /**
   * The value, as data rather than as text.
   *
   * `null` means that side reported NOTHING, which is not zero — the distinction the
   * whole screen exists to preserve. A spreadsheet gets an empty cell for it and a
   * real number everywhere else, so a payroll clerk can sum the column and cannot
   * accidentally sum a dash.
   */
  value: (r: ClosePerson) => number | string | null;
  /** Column width in millimetres, for the landscape PDF. */
  mm: number;
  /** Column width in characters, for Excel. */
  wch: number;
  /**
   * Shown as a dash on screen when it is zero, purely to quieten the table.
   *
   * Only ever applied to the PDF, which is the printed screen. The spreadsheet keeps
   * the zero, because a zero owed and an unreported figure are different facts and
   * only one of them belongs in a SUM.
   */
  dashWhenZero?: boolean;
  /**
   * Held as a positive amount (hours deducted) but SHOWN with a minus sign in red,
   * because it comes off the pay. Display only: the spreadsheet keeps the positive
   * number so the "Deducted" column still sums the way its header reads.
   */
  showNegative?: boolean;
  /**
   * Printed whatever the print settings say. Only the name: a row of figures with no
   * name on it cannot be paid from, and "Clear all" must not be able to produce one.
   */
  alwaysPrinted?: boolean;
  /**
   * Left out of the printed sheet, the PDF and the Excel workbook until somebody ticks
   * it in the print settings. Still on screen.
   */
  printOff?: boolean;
}

export const CLOSE_COLUMNS: CloseColumn[] = [
  { key: "name", header: "Employee", band: "who", align: "left", value: (r) => r.name, mm: 34, wch: 26, alwaysPrinted: true },
  // The badge number, beside the name: it is what tells two Ana Silvas apart on paper.
  { key: "employeeRef", header: "Emp. no.", band: "who", align: "left", value: (r) => r.employeeRef ?? null, mm: 13, wch: 10 },
  { key: "shift", header: "Shift", band: "who", align: "left", value: (r) => r.shift, mm: 17, wch: 16 },
  { key: "department", header: "Department", band: "who", align: "left", value: (r) => r.department, mm: 21, wch: 16 },
  // Where the board places them. Read from `headcount_areas`, so a line added on the
  // board appears here without a code change.
  // The day they left the company. Empty for current staff; a leaver stays in the close
  // for the days they worked, and this is what tells the accountant why the row is short.
  // The first day of somebody who started during the period. Empty for everybody who
  // was already here; tells the accountant why a new starter's row is short.
  { key: "startedOn", header: "Started on", band: "who", align: "left", value: (r) => (r.startedOn ? ukDate(r.startedOn) : null), mm: 16, wch: 12 },
  { key: "leftOn", header: "Left on", band: "who", align: "left", value: (r) => (r.leftOn ? ukDate(r.leftOn) : null), mm: 16, wch: 12 },
  { key: "line", header: "Line", band: "who", align: "left", value: (r) => r.lineName ?? null, mm: 19, wch: 16 },
  // The CSV always carried the rota and the screen never did. Off the paper by default
  // because it is wide and the shift beside it usually says the same.
  { key: "rota", header: "Rota", band: "who", align: "left", value: (r) => r.patternName, mm: 18, wch: 16, printOff: true },
  { key: "comment", header: "Comments", band: "who", align: "left", value: (r) => r.comment ?? null, mm: 48, wch: 42 },

  { key: "shiftsDue", header: "Due", band: "shifts", align: "right", value: (r) => r.shiftsDue, mm: 10, wch: 8 },
  { key: "shiftsWorked", header: "Worked", band: "shifts", align: "right", value: (r) => r.shiftsWorked, mm: 13, wch: 9 },
  { key: "shiftBalance", header: "+/−", band: "shifts", align: "right", value: (r) => r.shiftBalance, mm: 11, wch: 8 },

  { key: "openingHours", header: "Opening bank", band: "clockedHours", align: "right", value: (r) => r.openingHours, mm: 15, wch: 13 },
  { key: "clockedOtHours", header: "Period", band: "clockedHours", align: "right", value: (r) => r.clockedOtHours, mm: 13, wch: 10 },
  { key: "closingHours", header: "Closing bank", band: "clockedHours", align: "right", value: (r) => r.closingHours, mm: 15, wch: 13 },
  { key: "overtimeHours", header: "Overtime", band: "clockedHours", align: "right", value: (r) => r.overtimeHours, mm: 14, wch: 11 },
  // Every short hour of the period, day by day, before the days over are set against
  // them. Beside "Deducted", which is the net, so the two can be read together.
  { key: "negativeHours", header: "Negative", band: "clockedHours", align: "right", value: (r) => r.negativeHours ?? 0, mm: 14, wch: 11, dashWhenZero: true, showNegative: true },
  { key: "owedHours", header: "Deducted", band: "clockedHours", align: "right", value: (r) => r.owedHours, mm: 14, wch: 11, dashWhenZero: true, showNegative: true },
  { key: "payrollOtHours", header: "Payroll OT", band: "clockedHours", align: "right", value: (r) => r.payrollOtHours, mm: 14, wch: 11 },
  { key: "deltaHours", header: "Δ", band: "clockedHours", align: "right", value: (r) => r.deltaHours, mm: 11, wch: 9 },

  { key: "daysPresent", header: "Present", band: "daysAway", align: "right", value: (r) => r.daysPresent, mm: 13, wch: 9 },
  { key: "sick", header: "Sick", band: "daysAway", align: "right", value: (r) => r.sick, mm: 10, wch: 8, dashWhenZero: true },
  { key: "holiday", header: "Holiday", band: "daysAway", align: "right", value: (r) => r.holiday, mm: 13, wch: 9, dashWhenZero: true },
  { key: "unpaid", header: "Unpaid", band: "daysAway", align: "right", value: (r) => r.unpaid, mm: 12, wch: 9, dashWhenZero: true },
  // Every absence that is not sick, holiday or unpaid — training, compassionate, a
  // code the clocks invented. The CSV carried it; the screen and the paper dropped it,
  // so a day away of that kind was on no printed page at all.
  { key: "otherAbsence", header: "Other", band: "daysAway", align: "right", value: (r) => r.otherAbsence, mm: 11, wch: 8, dashWhenZero: true },

  // What the sick and unpaid days above cost in hours: TimeMoto credits one hour of the
  // day and leaves the rest short (11 of 12, 7 of 8).
  { key: "sickHours", header: "Sick (h)", band: "absenceHours", align: "right", value: (r) => r.sickHours ?? 0, mm: 12, wch: 10, dashWhenZero: true },
  { key: "unpaidHours", header: "Unpaid (h)", band: "absenceHours", align: "right", value: (r) => r.unpaidHours ?? 0, mm: 13, wch: 11, dashWhenZero: true },

  { key: "partDayHours", header: "Part day (h)", band: "boardHours", align: "right", value: (r) => r.partDayHours, mm: 14, wch: 12, dashWhenZero: true },
];

/** The bands whose figures are hours, printed with two decimals. */
export const HOUR_BANDS: ReadonlySet<CloseBand> = new Set(["clockedHours", "boardHours", "absenceHours"]);

export interface CloseBandSpan {
  band: CloseBand;
  label: string | null;
  /** How many columns the band covers — the number the screen used to get wrong. */
  span: number;
}

/**
 * The bands, in order, with the span each one actually covers.
 *
 * Counted off the columns rather than written down, so a column added to the middle of
 * a band cannot leave the header one short. That is exactly how the screen's `colSpan`
 * came to be two columns adrift.
 */
export function closeBandSpans(columns: CloseColumn[] = CLOSE_COLUMNS): CloseBandSpan[] {
  const spans: CloseBandSpan[] = [];
  for (const c of columns) {
    const last = spans[spans.length - 1];
    if (last && last.band === c.band) last.span += 1;
    else spans.push({ band: c.band, label: BAND_LABELS[c.band], span: 1 });
  }
  return spans;
}

/**
 * A row as a spreadsheet should hold it: numbers stay numbers, null stays null.
 *
 * No formatting, no dashes, no thousands separators. The moment an hour figure becomes
 * the string "12.00" it stops being summable, and this file's only job on the Excel
 * side is to hand payroll a column they can add up.
 */
export function closeExportValues(
  r: ClosePerson,
  columns: CloseColumn[] = CLOSE_COLUMNS,
): (number | string | null)[] {
  return columns.map((c) => c.value(r));
}

/**
 * The same row as the printed page shows it.
 *
 * A dash for anything unreported, and a dash for the zeros the screen quietens. Hours
 * carry two decimals because they are money; shifts and days are whole, because a half
 * shift is not something the board can record.
 */
export function closeDisplayValues(
  r: ClosePerson,
  columns: CloseColumn[] = CLOSE_COLUMNS,
): string[] {
  return columns.map((c) => {
    const v = c.value(r);
    // On paper the leaver is flagged beside the name, whether or not "Left on" is ticked.
    if (c.key === "name" && (r.leftOn || r.startedOn)) {
      const tags = [r.startedOn && `started ${ukDate(r.startedOn)}`, r.leftOn && `left ${ukDate(r.leftOn)}`].filter(Boolean);
      return `${r.name} (${tags.join(", ")})`;
    }
    if (v == null) return "—";
    if (typeof v === "string") return v || "—";
    if (v === 0 && c.dashWhenZero) return "—";
    if (c.showNegative && v > 0) return `-${v.toFixed(2)}`;
    // The shift balance is the one figure whose sign is the answer: "+2" and "2" read
    // differently to somebody deciding whether to pay.
    if (c.key === "shiftBalance") return v > 0 ? `+${v}` : String(v);
    return Number.isInteger(v) && !HOUR_BANDS.has(c.band)
      ? String(v)
      : v.toFixed(2);
  });
}

/**
 * The totals row under the register, in the same display rule as the rows above it.
 *
 * The close used to carry its totals in a separate summary — eight cards on screen, a
 * crew table on paper — and the register itself ended without a total, so the sheet
 * somebody is paid from never added itself up. One row at the foot of the table now
 * does that job: every numeric column is the sum of the values the column shows, and
 * a column where nobody reported anything totals to a dash, never a nought.
 *
 * Display only: nothing here feeds a calculation. The per-person figures are built
 * upstream and this row only adds up what is already on the sheet.
 */
export function closeTotalValues(
  rows: ClosePerson[],
  columns: CloseColumn[] = CLOSE_COLUMNS,
): string[] {
  return columns.map((c) => {
    if (c.key === "name") return `Total · ${rows.length} ${rows.length === 1 ? "person" : "people"}`;
    const nums = rows
      .map((r) => c.value(r))
      .filter((v): v is number => typeof v === "number");
    if (nums.length === 0) return c.align === "right" ? "—" : "";
    const sum = Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
    if (c.key === "shiftBalance") return sum > 0 ? `+${sum}` : String(sum);
    if (sum === 0 && c.dashWhenZero) return "—";
    if (c.showNegative && sum > 0) return `-${sum.toFixed(2)}`;
    return Number.isInteger(sum) && !HOUR_BANDS.has(c.band)
      ? String(sum)
      : sum.toFixed(2);
  });
}

/* ─── What goes on paper ──────────────────────────────────────────────────── */

/**
 * Columns added after a browser may have saved its own choice. A choice read from an
 * older storage key gets these once; anything removed after that stays removed, because
 * the new key then holds the choice as it was made.
 */
export const COLUMNS_ADDED_SINCE_SAVED_CHOICE = ["comment", "startedOn", "leftOn", "negativeHours", "sickHours", "unpaidHours"];

/** An older saved column choice, with the columns added since then included once. */
export function carryColumnChoice(saved: string[]): string[] {
  return [...saved, ...COLUMNS_ADDED_SINCE_SAVED_CHOICE.filter((k) => !saved.includes(k))];
}

/** The columns printed when nobody has chosen. */
export const DEFAULT_PRINT_KEYS: string[] = CLOSE_COLUMNS.filter((c) => !c.printOff).map((c) => c.key);

/** Every column that can be printed, i.e. all of them. "Select all". */
export const ALL_PRINT_KEYS: string[] = CLOSE_COLUMNS.map((c) => c.key);

/** "Clear all": everything but the name, which cannot be cleared. */
export const MIN_PRINT_KEYS: string[] = CLOSE_COLUMNS.filter((c) => c.alwaysPrinted).map((c) => c.key);

/**
 * The columns a selection prints, in the close's own order.
 *
 * The order is the definition's and not the order things were ticked in: the bands
 * are drawn over runs of neighbouring columns, and a column ticked out of order would
 * split "Hours · from the clocks" in two. Unknown keys (a column renamed since the
 * choice was saved) are ignored, and the name is always there.
 */
export function pickPrintColumns(keys: readonly string[]): CloseColumn[] {
  const want = new Set(keys);
  return CLOSE_COLUMNS.filter((c) => c.alwaysPrinted || want.has(c.key));
}

/** A4 portrait, less the close's 10 mm margins: what fits standing up. */
export const PORTRAIT_MM = 190;

/**
 * Which way up the paper goes for these columns.
 *
 * The widths are proportions, so anything fits on landscape; portrait is chosen only
 * when the columns' natural widths fit across it, so a narrow selection — name and the
 * hours — is printed as an ordinary page rather than a strip down a sideways one.
 */
export function printOrientation(columns: readonly CloseColumn[]): "portrait" | "landscape" {
  return columns.reduce((s, c) => s + c.mm, 0) <= PORTRAIT_MM ? "portrait" : "landscape";
}
