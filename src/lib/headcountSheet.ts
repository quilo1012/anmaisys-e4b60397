// `xlsx-js-style`, not `xlsx`: the same library and the same API, and the only one of
// the two that writes a cell's fill. Every other coloured export in the app uses it.
import XLSX from "xlsx-js-style";
import { claimsLeadership, keepsLeadership } from "@/lib/leaderMark";
import { sheetBandOf } from "@/lib/headcountBlocks";
import { holidayPortion, isHalfDay, isWorkingHalfDay } from "@/lib/halfDay";
import { placementHours, type ConfirmedAsk, type WorkedMarks } from "@/lib/boardOvertime";
import { statusForPlacement, type RotaCover } from "@/lib/rotaStatus";
import { boardShiftFor } from "@/hooks/useHeadcount";
import type { HeadcountArea, HeadcountEmployee, Allocation, AllocStatus } from "@/hooks/useHeadcount";

/** Rows that label a block or a total rather than naming a person. */
const NOT_A_NAME = /^(total|totals|total staff.*|absence[s]?|holiday[s]?|overtime|support|production|off|—|-)$/i;

/**
 * Blocks written under the columns, in the order the factory's sheet has them.
 *
 * `also` is what the company spreadsheet heads the same block with. Its overtime
 * column says "Overtime staff", which did not equal "Overtime" and so was read as a
 * column nobody claimed — everybody working an overtime day was dropped in silence.
 */
const STATUS_BLOCKS: { label: string; status: AllocStatus; also?: string[] }[] = [
  { label: "Sickness", status: "sick", also: ["Sick", "Sickness absence"] },
  { label: "Unpaid", status: "unpaid", also: ["Unpaid leave", "Unpaid Leave"] },
  { label: "Holidays", status: "holiday", also: ["Holiday", "Annual leave"] },
  { label: "Overtime", status: "overtime", also: ["Overtime staff", "OT"] },
  // Written by the export only on a day somebody is in it; read back by its heading.
  { label: "Other department", status: "other_department", also: ["Other dept", "Other dept.", "Another department"] },
];

/**
 * The company sheet's single away column.
 *
 * It has one "Absence" and the board has two answers — Sickness and Unpaid — and
 * which one a name belongs under is a payroll fact, not something to pick quietly.
 * So the column is recognised and reported, and the names under it are written only
 * once the office says what it means (`absenceAs`).
 */
const ABSENCE_LABELS = ["Absence", "Absences", "Absent"];

export interface SheetDay {
  /** yyyy-mm-dd */
  date: string;
  shift: string;
}

export interface ImportedAllocation {
  date: string;
  shift: string;
  employeeId: string;
  areaId: string | null;
  status: AllocStatus;
  /** The name as the sheet writes it, without the time or the bracket. */
  sheetName?: string | null;
  /** "14:00" when the sheet writes a time beside the name. */
  sheetStartTime?: string | null;
  /** "training" when the sheet writes a bracket beside the name. */
  sheetTag?: string | null;
}

/**
 * "Gabriel 14:00" → Gabriel, 14:00. "WEBISTER ( training )" → WEBISTER, training.
 * The name keeps the sheet's own capitals; the time is normalised to hh:mm and the
 * bracket to lower case.
 */
export function splitSheetName(raw: string): { name: string; startTime: string | null; tag: string | null } {
  let s = String(raw ?? "");
  let tag: string | null = null;
  const br = s.match(/\(([^)]*)\)/);
  if (br) {
    tag = br[1].trim().toLowerCase() || null;
    s = s.replace(/\([^)]*\)/g, " ");
  }
  let startTime: string | null = null;
  const t = s.match(/(^|\s)(\d{1,2})[:.](\d{2})(?=\s|$)/);
  if (t && Number(t[2]) < 24 && Number(t[3]) < 60) {
    startTime = `${t[2].padStart(2, "0")}:${t[3]}`;
    s = s.replace(t[0], " ");
  }
  return { name: s.replace(/\s+/g, " ").trim(), startTime, tag };
}

/** Two different spellings on the sheet that point at the same person on the same day. */
export interface NameConflict {
  key: string;
  date: string;
  employeeId: string;
  fullName: string;
  spellings: string[];
}

/** A name on the sheet that was not written to the board, and why. */
export interface UnmatchedName {
  name: string;
  column: string;
  date: string;
  /** `ambiguous`: more than one person answers to it. `unknown`: nobody does. */
  /**
   * `otherShift`: exactly one person answers to the name, and they are on the other
   * crew. Offered, never taken — see `resolve`.
   */
  reason: "ambiguous" | "unknown" | "otherShift";
  /** Who it could be, for the picker. Empty when nobody on the payroll answers to it. */
  candidates: { id: string; full_name: string }[];
}

export interface ImportPreview {
  matched: ImportedAllocation[];
  /** Names the sheet had that no employee answers to. */
  unmatchedNames: UnmatchedName[];
  /** Column headings that are not an area on the board. */
  unknownColumns: string[];
  /**
   * Whose sheet this looks like: distinct people the names point at, by the board they
   * belong to — those placed, and those refused for being on the other crew.
   *
   * The company's workbook never says which shift it is, and the board opens on the
   * shift that is running, so the day sheet opened before six in the morning was
   * written onto the Night board without a word. The file cannot say; the people in it
   * can. The dialog reads this and refuses a board most of the sheet does not work on.
   */
  crews: { Day: number; Night: number };
  /** Sheets whose tab name is not a date we can read. */
  skippedSheets: string[];
  /**
   * Tabs that say they are the other board. A workbook with "04.08 Day" and
   * "04.08 Night" used to land both on whichever board the dialog was opened from,
   * and the night crew were written onto the day.
   */
  otherShiftSheets: string[];
  days: string[];
  /**
   * Whether the sheet has an Absence column. True with no `absenceAs` given means
   * names were held back waiting for an answer, not that there were none.
   */
  absenceColumnFound: boolean;
  /** Different spellings resolving to one person on one day — waiting for a choice. */
  conflicts: NameConflict[];
}

/**
 * `Line 5 (A&B)` and `line 5` both mean Line 5 — and `JOAO` means João.
 *
 * The accents come off first, and not as a nicety. Everything outside a–z becomes a
 * space, so "João" was read as the two words "jo" and "o": the sheet's "JOAO SILVA"
 * matched nobody, and "Jose" became a prefix that João and José both answered to. The
 * line types in capitals without accents and the payroll has them, every day.
 */
function normalise(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim().toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** Month names a tab is headed with, English and Portuguese, accents already off. */
const MONTH_NAMES: [string, number][] = [
  ["january", 1], ["janeiro", 1], ["february", 2], ["fevereiro", 2], ["march", 3], ["marco", 3],
  ["april", 4], ["abril", 4], ["may", 5], ["maio", 5], ["june", 6], ["junho", 6],
  ["july", 7], ["julho", 7], ["august", 8], ["agosto", 8], ["september", 9], ["setembro", 9],
  ["october", 10], ["outubro", 10], ["november", 11], ["novembro", 11], ["december", 12], ["dezembro", 12],
];

/**
 * "Aug", "August", "ago" — the name or the start of it, three letters at least.
 * Not any word that opens with the same three: a tab called "Outros 3" is not the
 * 3rd of October, and a date guessed is worse than a tab reported.
 */
function monthNamed(word: string): number | null {
  const w = normalise(word);
  if (w.length < 3) return null;
  return MONTH_NAMES.find(([name]) => name.startsWith(w))?.[1] ?? null;
}

/** A date the calendar has, or null. `31.02` is a typo, not the 3rd of March. */
function ymd(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Which board a tab or a title says it is for, when it says. */
function shiftNamed(text: string): "Day" | "Night" | null {
  // Whole words: "Monday 04.08" is not the day board announcing itself.
  if (/\bnight\b/i.test(text)) return "Night";
  if (/\bday\b/i.test(text)) return "Day";
  return null;
}

/**
 * A tab name back into a date.
 *
 * The factory names tabs after the day — "04.08", "Mon 04/08", "4 Aug". A tab we
 * cannot read is reported rather than guessed at, because writing a day's allocation
 * onto the wrong date is worse than not writing it.
 */
export function parseSheetDate(name: string, fallbackYear: number): string | null {
  const cleaned = name.trim();
  // ISO first, and not by preference: `2026-08-04` contains `26-08-04`, which the
  // day-first pattern below reads as the 26th of August 2004.
  const iso = cleaned.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return ymd(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const dmy = cleaned.match(/(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?/);
  if (dmy) return ymd(dmy[3] ? Number(dmy[3]) : fallbackYear, Number(dmy[2]), Number(dmy[1]));

  // "4 Aug", "Tue 4 August 2026", "Aug 4". The comment above has always promised the
  // first of these; nothing read it, so every such tab was reported as undated.
  const month = "([A-Za-zç]{3,9})";
  const dayFirst = cleaned.match(new RegExp(`(\\d{1,2})\\s*(?:de\\s+)?${month}\\.?(?:\\s+(?:de\\s+)?(\\d{4}))?`, "i"));
  const monthFirst = cleaned.match(new RegExp(`${month}\\.?\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?`, "i"));
  for (const [hit, d, name] of [
    [dayFirst, dayFirst?.[1], dayFirst?.[2]],
    [monthFirst, monthFirst?.[2], monthFirst?.[1]],
  ] as const) {
    const m = name ? monthNamed(name) : null;
    if (hit && m) return ymd(hit[3] ? Number(hit[3]) : fallbackYear, m, Number(d));
  }
  return null;
}

/**
 * The columns the company's own sheet has, built from the data rather than a list
 * in this file.
 *
 * `sheet_label` renames one — the system says "Line 5", the sheet says
 * "Line 5 (A&B)". `sheet_group` merges several into one: Capsules Machine 1 and 2
 * are two areas on the board and a single "Pill line" column on the sheet.
 *
 * Anything with neither keeps its own name and still gets a column. That is the
 * point of doing it this way: a hard-coded column list would have dropped Gel Line
 * for being empty today and silently lost whoever is put there tomorrow.
 */
const columnsOf = (areas: HeadcountArea[]) => {
  const cols: { label: string; areas: HeadcountArea[] }[] = [];
  for (const a of areas) {
    // sheet_label can be a comma list of spellings ("Runner, Wrapping"); the heading is
    // the first one, so the exported file imports back through the same alias map.
    const label = String(a.sheet_group ?? a.sheet_label ?? a.name).split(",")[0].trim() || a.name;
    const existing = cols.find((c) => c.label === label);
    if (existing) existing.areas.push(a);
    else cols.push({ label, areas: [a] });
  }
  return cols;
};

/**
 * How the exported sheet is coloured — the fills of `Production Headcount <month>.xlsx`,
 * read from the file itself rather than matched by eye: FFFF00 headings, D9D9D9 for the
 * leader on the first row, 92D050 for every Total and for Holidays / Overtime, FF0000
 * for absence, 7030A0 for "Total staff in Production". Arial 12, centred, a thin border
 * on every cell of a column.
 *
 * The export used to be the right words in an unformatted grid, and the office went on
 * keeping the old workbook beside it because that one could be read from across the room.
 */
type SheetLook = "title" | "label" | "summary" | "heading" | "away" | "leave" | "name" | "planned" | "leader" | "total" | "grand";

const THIN = { style: "thin", color: { rgb: "000000" } };
const BOXED = { top: THIN, bottom: THIN, left: THIN, right: THIN };
const CENTRED = { horizontal: "center", vertical: "center", wrapText: true };
const filled = (rgb: string, font: Record<string, unknown> = {}) => ({
  fill: { patternType: "solid", fgColor: { rgb } },
  font: { name: "Arial", sz: 12, color: { rgb: "000000" }, ...font },
  alignment: CENTRED,
  border: BOXED,
});

const SHEET_LOOKS: Record<SheetLook, Record<string, unknown>> = {
  title: { font: { name: "Arial", sz: 14, bold: true } },
  label: { font: { name: "Arial", sz: 10, bold: true, color: { rgb: "595959" } } },
  // Sentences in a column sized for a first name: wrapped, or they are cut at the cell.
  summary: { font: { name: "Arial", sz: 9 }, alignment: { wrapText: true, vertical: "center" } },
  heading: filled("FFFF00", { bold: true }),
  away: filled("FF0000", { bold: true, color: { rgb: "FFFFFF" } }),
  leave: filled("92D050", { bold: true }),
  name: { font: { name: "Arial", sz: 12 }, alignment: CENTRED, border: BOXED },
  // A name the rota put there, not a planner: grey italic, so a future day reads as a
  // plan and the morning's board is still what is checked.
  planned: { font: { name: "Arial", sz: 12, italic: true, color: { rgb: "595959" } }, alignment: CENTRED, border: BOXED },
  leader: filled("D9D9D9", { bold: true }),
  total: filled("92D050"),
  grand: filled("7030A0", { bold: true, color: { rgb: "FFFFFF" } }),
};

/**
 * People due in with no line to stand on — a rota name with no standing place, or a
 * saved row with no area. Every working row used to need an area to print, so these
 * were in no column at all and the totals were short by exactly them.
 */
export const NO_LINE_COLUMN = "Due in — no line yet";

/** The away columns keep the colour the company's sheet gives them. */
const STATE_LOOK: Record<string, SheetLook> = {
  Absence: "away", Sickness: "away", Unpaid: "away",
  Holidays: "leave", Overtime: "leave", "Overtime staff": "leave",
  // A figura que a folha existe para carregar. Roxa, como na planilha da empresa,
  // onde é a única célula que não é nem um nome nem uma contagem de coluna.
  "Total staff in Pr": "grand",
};

/**
 * The board for a range of days, one sheet per day, in the factory's own layout.
 *
 * Production areas are the columns with names stacked underneath, then a Total row,
 * then the support areas, then Absence / Holidays / Overtime, then the headcount the
 * sheet is actually for. It is written to be recognised, not to be elegant: this is
 * the shape people already read every morning.
 */
/**
 * The board's own reading of a working row's hours (`placementHours` / `workedWindow`):
 * the marks, and the worked span the sheet writes ("06–18") when somebody stayed past
 * the booked end or came in before its start. Null for a row that is not working.
 */
export function sheetHoursOf(
  a: Allocation, date: string, shift: string, asks: ReadonlyArray<ConfirmedAsk> = [],
): { marks: WorkedMarks; extended: string | null } | null {
  if (a.status !== "assigned" && a.status !== "overtime") return null;
  const h = placementHours(a, date, shift, asks);
  const short = (t: string) => (t.endsWith(":00") ? t.slice(0, 2) : t);
  const [ws, we] = h.workedSpan.split("–");
  return { marks: h.marks, extended: h.marks.stayLate || h.marks.earlyStart ? `${short(ws)}–${short(we)}` : null };
}

export function buildHeadcountWorkbook(input: {
  days: SheetDay[];
  areas: HeadcountArea[];
  employeeById: Map<string, HeadcountEmployee>;
  allocationsFor: (date: string, shift: string) => Array<Allocation & { planned?: boolean }>;
  /** Confirmed asks per person for a day, so a stay-late reads against the ask's end. */
  asksFor?: (date: string, shift: string) => ReadonlyMap<string, ReadonlyArray<ConfirmedAsk>> | undefined;
}): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const production = columnsOf(input.areas.filter((a) => sheetBandOf(a) === "production"));
  const support = columnsOf(input.areas.filter((a) => sheetBandOf(a) !== "production"));

  for (const day of input.days) {
    const allocs = input.allocationsFor(day.date, day.shift);
    const asks = input.asksFor?.(day.date, day.shift);
    const nameOf = (a: Allocation) => a.sheet_name ?? input.employeeById.get(a.employee_id)?.full_name ?? "";
    // A stay-late / early start is written as the hours worked, "Name (06–18)".
    const workedName = (a: Allocation) => {
      const n = nameOf(a);
      const x = n ? sheetHoursOf(a, day.date, day.shift, asks?.get(a.employee_id))?.extended : null;
      return x ? `${n} (${x})` : n;
    };

    const working = allocs.filter((a) => a.status === "assigned" || a.status === "overtime");
    // Leader first, then by name. The first row of a column on the company's sheet is
    // who runs it, in grey; alphabetical order put them wherever their name fell.
    const inColumn = (col: { areas: HeadcountArea[] }) => {
      const ids = new Set(col.areas.map((a) => a.id));
      return working.filter((a) => a.area_id && ids.has(a.area_id))
        .map((a) => ({ name: workedName(a), leader: a.is_leader ?? false, planned: !!a.planned }))
        .filter((x) => x.name)
        .sort((x, y) => Number(y.leader) - Number(x.leader) || x.name.localeCompare(y.name));
    };

    const rows: (string | number)[][] = [];
    /** What each cell looks like, by `row,col`. Values and looks are kept apart so the
     *  rows stay exactly what the importer reads back. */
    const looks = new Map<string, SheetLook>();
    const paint = (r: number, c: number, look: SheetLook) => looks.set(`${r},${c}`, look);

    /**
     * One band of columns, as the company's sheet draws it.
     *
     * No heading row. The sheet has none — it opens straight on `Line 1`, and the two
     * bands are told apart by the Total row that closes the first one. `PRODUCTION`
     * and `SUPPORT` were this file's own invention, helpful on a screen and two rows
     * of ink on a sheet that is read by its columns.
     *
     * `figures` are columns that carry a number instead of a list of names — the
     * sheet's own `Total staff in Pr`, which has the headcount in its first cell and
     * nothing under it. It is a column and not a row because that is where the
     * company's sheet keeps it, and it is the figure people look for first.
     */
    type Cell = { name: string; leader: boolean; planned?: boolean };
    const band = (
      cols: { label: string; areas: HeadcountArea[] }[],
      extra: [string, Cell[]][] = [],
      figures: [string, number][] = [],
    ) => {
      if (cols.length === 0 && extra.length === 0) return 0;
      const labels = [...cols.map((c) => c.label), ...figures.map(([l]) => l), ...extra.map(([l]) => l)];
      const lists = [
        ...cols.map(inColumn),
        ...figures.map(([, n]): Cell[] => [{ name: String(n), leader: false }]),
        ...extra.map(([, cells]) => cells),
      ];
      // Na planilha a figura fica entre as áreas e as faltas — acabou de se somar o que
      // está em cima dela, e ainda não começaram os que não estão cá.
      const figureAt = new Set(figures.map((_, i) => cols.length + i));
      rows.push(labels);
      labels.forEach((l, c) => paint(rows.length - 1, c, c < cols.length ? "heading" : STATE_LOOK[l] ?? "heading"));
      // One spare row under the longest column, as the sheet has: room to write a name in.
      const depth = Math.max(0, ...lists.map((c) => c.length)) + 1;
      for (let i = 0; i < depth; i++) {
        rows.push(lists.map((c) => c[i]?.name ?? ""));
        lists.forEach((c, x) =>
          paint(rows.length - 1, x, figureAt.has(x) ? "grand" : c[i]?.leader ? "leader" : c[i]?.planned ? "planned" : "name"),
        );
      }
      // "Total" and the figure under it, green, the way every column on the sheet ends.
      // Except the figure columns: on the company's sheet `Total staff in Pr` has its
      // number in the first cell and an empty Total, because a total of a total is not
      // a number anybody reads.
      rows.push(lists.map((_, x) => (figureAt.has(x) ? "" : "Total")));
      lists.forEach((_, x) => !figureAt.has(x) && paint(rows.length - 1, x, "total"));
      rows.push(lists.map((c, x) => (figureAt.has(x) ? "" : c.length)));
      lists.forEach((_, x) => !figureAt.has(x) && paint(rows.length - 1, x, "total"));
      rows.push([]);
      // Only the area columns count towards the band subtotal; the states are people
      // who are not there.
      return cols.reduce((n, c) => n + inColumn(c).length, 0);
    };


    /**
     * As colunas de ausência, como a planilha as tem: uma `Absence`, não duas.
     *
     * A planilha da empresa tem UMA coluna de faltas e o board tem duas respostas —
     * Sickness e Unpaid. Escrevê-las separadas fazia o ficheiro deixar de se parecer
     * com a folha que toda a gente lê de manhã, que é a única razão de este export
     * existir com esta forma.
     *
     * Não se perde nada na volta: o importador deste mesmo ficheiro já reconhece a
     * coluna `Absence` e PERGUNTA ao escritório o que ela quer dizer (`absenceAs`),
     * em vez de adivinhar — porque sob qual das duas um nome cai é um facto de
     * salário. Um ficheiro antigo, com as duas colunas, continua a ser lido como
     * sempre foi.
     */
    const namesWith = (statuses: string[]): Cell[] =>
      allocs.filter((a) => statuses.includes(a.status)).map((a) => (a.status === "overtime" ? workedName(a) : nameOf(a))).filter(Boolean).sort()
        .map((name) => ({ name, leader: false }));

    // Holidays carries the half days too: a full-day holiday as a name, a half day as
    // "Name (half day)" — and a half day worked on a line is written there AND here,
    // the way the board draws it. The importer reads the bracket back as the marker
    // and folds the two cells into one row on the line.
    const holidayCells: Cell[] = [
      ...allocs.filter((a) => a.status === "holiday")
        .map((a) => ({ name: nameOf(a), half: isHalfDay(a) })),
      ...allocs.filter((a) => isWorkingHalfDay(a)).map((a) => ({ name: nameOf(a), half: true })),
    ].filter((x) => x.name).sort((x, y) => x.name.localeCompare(y.name))
      .map((x) => ({ name: x.half ? `${x.name} (half day)` : x.name, leader: false }));

    const states: [string, Cell[]][] = [
      ["Absence", namesWith(["sick", "unpaid"])],
      ["Holidays", holidayCells],
      // "Overtime staff" é como a planilha escreve a coluna. O importador já lê os
      // dois, por `also`, por isso uma folha antiga continua a entrar.
      ["Overtime staff", namesWith(["overtime"])],
    ];
    // Other department only on a day somebody is in it: the company sheet has no such
    // column, and an empty one every morning is a column nobody asked for.
    const elsewhere = namesWith(["other_department"]);
    if (elsewhere.length) states.push(["Other department", elsewhere]);
    const known = new Set(input.areas.map((a) => a.id));
    const noLine = working
      .filter((a) => !a.area_id || !known.has(a.area_id))
      .map((a) => ({ name: nameOf(a), leader: false, planned: !!a.planned }))
      .filter((x) => x.name)
      .sort((x, y) => x.name.localeCompare(y.name));
    if (noLine.length) states.unshift([NO_LINE_COLUMN, noLine]);
    // The away columns sit in the second band, beside Office and Maintenance, which is
    // where the company's sheet has them. Beside the lines they made the top band
    // sixteen columns wide, and a sheet that wide does not print on one page. The
    // importer reads a column by its heading, so where it stands changes nothing.
    const inProduction = band(production);

    // Contado antes de desenhar a banda, porque o número entra DENTRO dela: na
    // planilha `Total staff in Pr` é uma coluna da segunda banda, com a conta das
    // duas, e não uma linha no fim da folha. É a figura que as pessoas procuram
    // primeiro, e procuram-na onde ela sempre esteve.
    const inSupport = support.reduce((n, c) => n + inColumn(c).length, 0);
    // In, but on no line: counted in the total, never inside a band they are not in.
    band(support, states, [["Total staff in Pr", inProduction + inSupport + noLine.length]]);

    rows.push([]);
    // E uma linha só, que a planilha não tem, para a outra definição de "em produção".
    //
    // O sistema conta `kind = production` — as linhas e as máquinas. A planilha soma
    // as duas bandas impressas. Diferem pela Hygiene, pela Quality e pelo Runner:
    // gente de apoio que imprime na banda de produção. A coluna acima diz a da
    // planilha, que é a que a folha existe para carregar; esta linha diz a do sistema,
    // nomeada, para que ninguém tenha de descobrir de qual das duas veio um número.
    const byKind = input.areas
      .filter((a) => a.kind === "production")
      .reduce((n, a) => n + inColumn({ areas: [a] }).length, 0);
    rows.push(["On production lines (system: kind = production)", byKind]);
    paint(rows.length - 1, 0, "summary");
    // A day that has not happened, filled from the rota (`planDay`). Said in words as
    // well as in grey italic, because a printout in black and white loses the italic's
    // colour and nobody should read a plan as the morning's board.
    if (allocs.some((a) => a.planned)) {
      rows.push(["Planned from the rota — not yet the board for this day"]);
      paint(rows.length - 1, 0, "summary");
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    for (const [at, look] of looks) {
      const [r, c] = at.split(",").map(Number);
      const addr = XLSX.utils.encode_cell({ r, c });
      // An empty cell is not in the sheet at all, and a border needs a cell to be on.
      if (!ws[addr]) ws[addr] = { t: "s", v: "" };
      ws[addr].s = SHEET_LOOKS[look];
    }
    const width = Math.max(1, ...rows.map((r) => r.length));
    // The first column also carries the four summary lines, which are sentences.
    ws["!cols"] = Array.from({ length: width }, (_, c) => ({ wch: c === 0 ? 24 : 20 }));
    // A tab name Excel accepts: 31 characters, none of : \ / ? * [ ]
    const tab = `${day.date} ${day.shift}`.slice(0, 31).replace(/[:\\/?*[\]]/g, "-");
    XLSX.utils.book_append_sheet(wb, ws, tab);
  }

  return wb;
}

/** One cell of a printed column: a name, and what the sheet says beside it. */
export interface PrintSheetName {
  name: string;
  /** Printed grey on the first row, the way the sheet marks who runs the line. */
  leader: boolean;
  /** "Half day", "left 14:00" — what the office writes after the name by hand. */
  note?: string;
}

export interface PrintSheetColumn {
  label: string;
  /** Picks the heading's colour: yellow for a place, red / green for a state. */
  tone: "area" | "absence" | "holiday" | "overtime" | "training";
  names: PrintSheetName[];
}

export interface PrintSheetLayout {
  /** Line 1 … Runner: the top band of the company's sheet. */
  top: PrintSheetColumn[];
  /** Lab … Blender Team, then Absence, Holidays, Overtime staff. */
  bottom: PrintSheetColumn[];
  /** The purple cell: everyone working, both bands. The sheet's own SUM. */
  totalStaff: number;
}

/**
 * The day laid out the way the company's sheet lays it out — for paper.
 *
 * The board prints as the board: cards, chips, three sheets. What hangs by the lines
 * every morning is `Production Headcount <month>.xlsx`, and a supervisor reads that
 * shape without reading it. This is that shape, from the same two rules the workbook
 * uses (`sheetBandOf`, `columnsOf`), so paper, export and import cannot disagree about
 * which column a person is in.
 *
 * Two things differ from the board on purpose:
 *
 * - **One "Absence".** The board keeps Sickness and Unpaid apart because payroll needs
 *   to. The sheet has never said which, and a page pinned up by the lines is not where
 *   it should start.
 * - **Training and Other department appear only when somebody is in them.** The
 *   company sheet has neither column, and an empty one every day is a column nobody
 *   asked for.
 */
export function printSheetLayout(input: {
  areas: HeadcountArea[];
  allocations: Allocation[];
  employeeById: Map<string, HeadcountEmployee>;
  /** The board's date and shift and its confirmed asks, so hours read as worked. */
  boardDate?: string;
  shift?: string;
  confirmedAsks?: ReadonlyMap<string, ReadonlyArray<ConfirmedAsk>>;
}): PrintSheetLayout {
  const known = input.allocations.filter((a) => input.employeeById.has(a.employee_id));

  // First and last name, the way the line says it — a column is 23mm wide and
  // "Felipe de Oliveira Nascimento" took three lines of it, which is what pushed the
  // day onto a second sheet. Shortened only while it stays one person: if two people
  // on today's sheet would both read "Maria Santos", both keep every name they have.
  const shortOf = (full: string) => {
    const w = full.trim().split(/\s+/);
    return w.length > 2 ? `${w[0]} ${w[w.length - 1]}` : full.trim();
  };
  const wearers = new Map<string, Set<string>>();
  for (const a of known) {
    const k = shortOf(input.employeeById.get(a.employee_id)!.full_name).toLowerCase();
    wearers.set(k, (wearers.get(k) ?? new Set()).add(a.employee_id));
  }
  const printed = (full: string) => (wearers.get(shortOf(full).toLowerCase())?.size ?? 0) > 1 ? full.trim() : shortOf(full);

  const hhmm = (t: string | null | undefined) => (t ?? "").slice(0, 5);
  const cell = (a: Allocation, leader = false): PrintSheetName => {
    const h = input.boardDate && input.shift
      ? sheetHoursOf(a, input.boardDate, input.shift, input.confirmedAsks?.get(a.employee_id)) : null;
    const notes = [
      isHalfDay(a) ? (holidayPortion(a) === 0.75 ? "¾ day holiday" : "Half day") : "",
      a.arrived_late_at && (!h || h.marks.lateStart) ? `in ${hhmm(a.arrived_late_at)}` : "",
      a.left_early_at && (!h || h.marks.earlyFinish) ? `left ${hhmm(a.left_early_at)}` : "",
      h?.extended ? `worked ${h.extended}` : "",
    ].filter(Boolean);
    return {
      name: a.sheet_name ?? printed(input.employeeById.get(a.employee_id)!.full_name),
      leader,
      ...(notes.length ? { note: notes.join(", ") } : {}),
    };
  };
  // Leader first, then by name — the first row of a column is who runs it.
  const ordered = (cells: PrintSheetName[]) =>
    cells.sort((x, y) => Number(y.leader) - Number(x.leader) || x.name.localeCompare(y.name));

  const working = known.filter((a) => a.status === "assigned" || a.status === "overtime");
  const place = (col: { label: string; areas: HeadcountArea[] }): PrintSheetColumn => {
    const ids = new Set(col.areas.map((a) => a.id));
    return {
      label: col.label,
      tone: "area",
      names: ordered(working.filter((a) => a.area_id && ids.has(a.area_id)).map((a) => cell(a, a.is_leader ?? false))),
    };
  };
  const state = (label: string, tone: PrintSheetColumn["tone"], statuses: AllocStatus[]): PrintSheetColumn => ({
    label, tone, names: ordered(known.filter((a) => (statuses as string[]).includes(a.status)).map((a) => cell(a))),
  });

  const active = input.areas.filter((a) => a.active !== false);
  const top = columnsOf(active.filter((a) => sheetBandOf(a) === "production")).map(place);
  const support = columnsOf(active.filter((a) => sheetBandOf(a) !== "production")).map(place);
  const training = state("Training", "training", ["training"]);
  // Yellow, like a place: they are working, only for another department.
  const elsewhere = state("Other department", "area", ["other_department"]);

  return {
    top,
    bottom: [
      ...support,
      state("Absence", "absence", ["sick", "unpaid"]),
      {
        // A half day worked on a line is on its line and here too, as the board draws it.
        // The purple total counts area columns only, so it is still counted once.
        label: "Holidays", tone: "holiday",
        names: ordered([
          ...known.filter((a) => a.status === "holiday").map((a) => cell(a)),
          ...known.filter((a) => isWorkingHalfDay(a)).map((a) => cell(a)),
        ]),
      },
      {
        label: "Overtime staff", tone: "overtime",
        names: ordered(known
          .filter((a) => a.status === "overtime")
          .map((a) => cell(a))),
      },
      ...(training.names.length ? [training] : []),
      ...(elsewhere.names.length ? [elsewhere] : []),
    ],
    totalStaff: [...top, ...support].reduce((n, c) => n + c.names.length, 0),
  };
}

/**
 * The same layout, read back.
 *
 * Matching is deliberately timid, and stays that way: it never picks between two
 * people who both answer to a name. What changed is how much it can settle without
 * picking. Measured against `Production Headcount August.xlsx`, the company's own
 * sheet for four days in August, the old rule matched 188 names and dropped 61 —
 * a quarter of the factory, every month, placed again by hand.
 *
 * The four things those 61 were:
 *
 * 1. **Written short.** "RICARDO F", "LUIS FERN", "Aleks", "KAROL", "ANDERSON C".
 *    Each is a prefix of exactly one person on the payroll, so each is now taken.
 * 2. **A first name two people share.** "Lucas" under Office is Lucas Duarte and
 *    cannot be Lucas Gloor, because the column has a department and so does he. That
 *    is not a guess; where the column does not settle it, it is still refused.
 * 3. **Spelled the way the line spells it.** "LUCAS GLOR", "Crsitiano", "GYOVANI",
 *    "Gimenez". No rule should guess at a typo. It is written on the person once,
 *    in `sheet_aliases`, and read from there after.
 * 4. **Not on this board at all.** Quality and Maintenance are on the night crew and
 *    on the day sheet both; "Toni" and "Ismael" could never match while the roster
 *    held one board. The caller now hands over everybody, and a name two boards share
 *    goes to the one the sheet is for.
 *
 * `assigned` is the last word — what somebody chose on screen, keyed by the name as
 * the sheet spells it. Same shape, and for the same reason, as `matchNames` in
 * `timeMotoSheet`.
 */
export function parseHeadcountWorkbook(
  wb: XLSX.WorkBook,
  ctx: {
    areas: HeadcountArea[];
    /**
     * Everybody, not only this board's crew. A name that belongs to both boards is
     * resolved to this one; a name only the other board has still lands, which is the
     * point — the factory's day sheet carries night-crew Quality and Maintenance.
     */
    roster: HeadcountEmployee[];
    shift: string;
    fallbackYear: number;
    /** Names settled on screen: the spelling on the sheet, to an employee id. */
    assigned?: Record<string, string>;
    /** What this sheet's single Absence column means. Unset holds those names back. */
    absenceAs?: AllocStatus;
    /** For a conflict (`date|employeeId`), the spelling that really is that person. */
    conflictChoice?: Record<string, string>;
  },
): ImportPreview {
  /**
   * Every name a column can go by, back to the area it means.
   *
   * All three, because the exporter writes whichever of them the area carries and
   * this has to read its own output back. `sheet_group` was the one missing: the
   * exporter merges Capsules Machine 1 and 2 into a single "Pill line" column, and
   * with only `name` in this map that column came back as unknown and everybody
   * standing in it was dropped — 47 people over the month this was found.
   *
   * A grouped column resolves to the first of its areas. The sheet does not say which
   * machine somebody was on, so this is the honest half of the answer: the right
   * column, and a placement inside it that takes one drag to correct.
   *
   * `sheet_label` takes a comma-separated list, because one area can be written
   * several ways across the same workbook. The Blender Room is "Assembly" on most
   * days, "Blender Team" on others and "Blender Room" on the rest — three columns for
   * one place. Without the list, two of the three come back as unknown columns and
   * everybody in them has to be placed again by hand.
   */
  const areaByName = new Map<string, HeadcountArea>();
  for (const a of ctx.areas) {
    for (const key of [a.name, a.sheet_label, a.sheet_group]) {
      if (!key) continue;
      for (const part of String(key).split(",")) {
        const k = normalise(part);
        if (k && !areaByName.has(k)) areaByName.set(k, a);
      }
    }
  }

  const push = (m: Map<string, HeadcountEmployee[]>, k: string, e: HeadcountEmployee) => {
    if (!k) return;
    const list = m.get(k) ?? [];
    if (!list.includes(e)) list.push(e);
    m.set(k, list);
  };

  const byAlias = new Map<string, HeadcountEmployee[]>();
  const byFull = new Map<string, HeadcountEmployee[]>();
  const byFirst = new Map<string, HeadcountEmployee[]>();
  const tokensOf = new Map<string, string[]>();
  for (const e of ctx.roster) {
    const full = normalise(e.full_name);
    const parts = full.split(" ").filter(Boolean);
    tokensOf.set(e.id, parts);
    push(byFull, full, e);
    push(byFirst, parts[0] ?? "", e);
    for (const a of String(e.sheet_aliases ?? "").split(",")) push(byAlias, normalise(a), e);
  }

  /**
   * "RICARDO F" is Ricardo Fernandes and cannot be Ricardo Marques.
   *
   * Either way round, because the sheet abbreviates and so does the payroll: the sheet
   * writes "LUIS FERN" for a man the payroll has as "Luis F".
   */
  const startsEitherWay = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
  const byPrefix = (parts: string[]) => ctx.roster.filter((e) => {
    const rt = tokensOf.get(e.id) ?? [];
    return rt.length >= parts.length && parts.every((x, i) => startsEitherWay(rt[i], x));
  });

  /**
   * "Elias Alves" is Elias Carvalho Alves.
   *
   * The payroll carries every name somebody was given and the line writes the first and
   * the last. `byPrefix` compares word for word from the left, so the sheet's second
   * word met the payroll's second and lost. Here the first name still has to be the
   * first name, and the rest have to appear later in the same order — middle names are
   * stepped over, never reordered. Two words at least: one word is `byFirst`'s question.
   */
  const bySkipping = (parts: string[]) => parts.length < 2 ? [] : ctx.roster.filter((e) => {
    const rt = tokensOf.get(e.id) ?? [];
    if (rt.length <= parts.length || !startsEitherWay(rt[0], parts[0])) return false;
    let at = 1;
    return parts.slice(1).every((x) => {
      while (at < rt.length && !rt[at].startsWith(x)) at++;
      return at++ < rt.length;
    });
  });

  /**
   * Two people answer to the name; the column may already know which.
   *
   * The board first — the sheet is one shift, and a Day name is a Day person when
   * both boards have one. Then the department: an Office column and an Office job is
   * the same fact written twice, not a coin toss. Either filter is skipped when it
   * would leave nobody, because narrowing to nothing is how a real person disappears.
   */
  const narrow = (list: HeadcountEmployee[], area: HeadcountArea | null) => {
    let c = list;
    const onBoard = c.filter((e) => boardShiftFor(e.shift_group) === ctx.shift);
    if (onBoard.length) c = onBoard;
    if (c.length > 1 && area?.department) {
      const sameJob = c.filter((e) => e.department === area.department);
      if (sameJob.length) c = sameJob;
    }
    return c;
  };

  type Resolved =
    | { emp: HeadcountEmployee }
    | { reason: "ambiguous" | "unknown" | "otherShift"; candidates: HeadcountEmployee[] };

  const resolve = (raw: string, area: HeadcountArea | null): Resolved => {
    const n = normalise(raw);
    if (!n) return { reason: "unknown", candidates: [] };
    const settled = ctx.assigned?.[raw.trim()] ?? ctx.assigned?.[n];
    if (settled) {
      const chosen = ctx.roster.find((e) => e.id === settled);
      if (chosen) return { emp: chosen };
    }
    // Exact before short: "Andre" is the two Andres, and must not also drag in
    // Andreia for starting with the same five letters.
    const parts = n.split(" ");
    const aliased = byAlias.get(n);
    for (const step of [aliased, byFull.get(n), byFirst.get(n), byPrefix(parts), bySkipping(parts)]) {
      if (!step?.length) continue;
      const c = narrow(step, area);
      if (c.length !== 1) return { reason: "ambiguous", candidates: c };
      // A Day sheet places Day people. The roster carries both crews so that Quality
      // and Maintenance — night crew, written on the day sheet — can be found at all,
      // and that made every name only a night person answers to a silent placement:
      // the sheet's "Marcio" is a day operator payroll spells another way, the one
      // Marcio the system knows works nights, and a month of Day board was written
      // with the night crew standing on it, as overtime, into the attendance record.
      // Being the only candidate is not the same as being the person. They are
      // offered in the preview, one click to accept; only a spelling somebody already
      // wrote on that person (`sheet_aliases`) or picked in this dialog is taken.
      // Somebody with no crew on file is on no other board; they are left as they were.
      const theirs = boardShiftFor(c[0].shift_group);
      if (step !== aliased && theirs && theirs !== ctx.shift) {
        return { reason: "otherShift", candidates: c };
      }
      return { emp: c[0] };
    }
    return { reason: "unknown", candidates: [] };
  };

  const out: ImportPreview = {
    matched: [], unmatchedNames: [], unknownColumns: [], skippedSheets: [], otherShiftSheets: [], days: [],
    crews: { Day: 0, Night: 0 },
    absenceColumnFound: false,
    conflicts: [],
  };
  // Every placement, by day and person, so two spellings of one person are seen
  // together rather than the second being dropped in silence.
  type Pending = { alloc: ImportedAllocation; column: string; candidates: HeadcountEmployee[] };
  const pending = new Map<string, Pending[]>();
  const keyOrder: string[] = [];
  const unknown = new Set<string>();

  /** A heading, as this sheet writes it, to what it means. */
  const headingOf = (cell: string) => {
    const k = normalise(cell);
    const area = areaByName.get(k);
    if (area) return { area } as const;
    const st = STATUS_BLOCKS.find((b) =>
      [b.label, ...(b.also ?? [])].some((l) => normalise(l) === k));
    if (st) return { status: st.status } as const;
    if (ABSENCE_LABELS.some((l) => normalise(l) === k)) return { absence: true } as const;
    return null;
  };

  for (const tab of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets[tab], { header: 1, blankrows: true });

    // The sheet's own title — "Day shift — 2026-08-04", which is what the exporter
    // writes in A1. A line on its own near the top, and only that: a date sitting in a
    // row of names is not the sheet saying what day it is.
    const title = grid.slice(0, 3)
      .map((r) => (r ?? []).map((c) => String(c ?? "").trim()).filter(Boolean))
      .find((r) => r.length === 1)?.[0] ?? "";

    // A tab that names the other board belongs to the other board. Everything in this
    // file is written as `ctx.shift`, so reading it would put the night crew on days.
    const says = shiftNamed(tab) ?? shiftNamed(title);
    if (says && says !== ctx.shift) { out.otherShiftSheets.push(tab); continue; }

    // The tab first. A workbook saved with one tab still called "Sheet1" was refused
    // whole, though its first line said the date in full.
    const date = parseSheetDate(tab, ctx.fallbackYear) ?? parseSheetDate(title, ctx.fallbackYear);
    if (!date) { out.skippedSheets.push(tab); continue; }
    if (!out.days.includes(date)) out.days.push(date);

    // Columns are claimed by the nearest heading row above them, so the same sheet
    // can carry a production block and a support block without them bleeding together.
    //
    // A column can be an area or one of the away states: the export prints Absence,
    // Holidays and Overtime as columns beside the lines, the way the company sheet
    // has them. Reading them only as row labels is what broke the round trip the
    // moment the export changed shape.
    type Col = ReturnType<typeof headingOf>;
    let columns: Col[] = [];

    /** One cell under one column, onto the board — or onto the list of what did not land. */
    const place = (cell: string, col: Col) => {
      if (!col || !cell || NOT_A_NAME.test(cell)) return;
      // A count row under a column is a number, not somebody called "7".
      if (/^\d+$/.test(cell)) return;
      const area = "area" in col ? col.area : null;
      const label = area ? area.name
        : "absence" in col ? ABSENCE_LABELS[0]
        : STATUS_BLOCKS.find((b) => b.status === col.status)!.label;
      // An explicit "(SICK)" in the source names the board status without a payroll
      // guess. Strip only that suffix for matching; the source workbook stays intact.
      const markedSick = "absence" in col && /\(\s*(?:sick|sickness)\s*\)$/i.test(cell);
      // Unlabelled Absence still needs the office to choose sickness or unpaid.
      if ("absence" in col) {
        out.absenceColumnFound = true;
        if (!markedSick && !ctx.absenceAs) return;
      }
      const parts = splitSheetName(cell);
      if (!parts.name) return;
      const r = resolve(parts.name, area);
      if (!("emp" in r)) {
        out.unmatchedNames.push({
          name: parts.name, column: label, date, reason: r.reason,
          candidates: r.candidates.map((e) => ({ id: e.id, full_name: e.full_name })),
        });
        return;
      }
      const key = `${date}|${r.emp.id}`;
      if (!pending.has(key)) { pending.set(key, []); keyOrder.push(key); }
      pending.get(key)!.push({
        column: label,
        candidates: [],
        alloc: {
          date, shift: ctx.shift, employeeId: r.emp.id,
          areaId: area ? area.id : null,
          status: area ? "assigned" : "absence" in col ? (markedSick ? "sick" : ctx.absenceAs ?? "sick") : col.status,
          sheetName: parts.name,
          sheetStartTime: parts.startTime,
          sheetTag: markedSick ? null : parts.tag,
        },
      });
    };

    for (const rawRow of grid) {
      const row = (rawRow ?? []).map((c) => String(c ?? "").trim());
      if (row.every((c) => !c)) { columns = []; continue; }

      const asCols: Col[] = row.map((c) => (c ? headingOf(c) : null));
      const hits = asCols.filter(Boolean).length;
      // A heading row is one where most of the filled cells name a column.
      const filled = row.filter(Boolean).length;
      if (filled > 0 && hits >= Math.max(1, Math.ceil(filled / 2))) {
        columns = asCols;
        // "Total staff  in Production" heads a figure, not a list of people. Measured
        // on the September workbook it was reported as an unknown column on every one of
        // 23 tabs — a warning that teaches people to ignore the warnings.
        row.forEach((c, i) => { if (c && !asCols[i] && !NOT_A_NAME.test(c.replace(/\s+/g, " "))) unknown.add(c); });
        continue;
      }

      const first = row[0] ?? "";
      const asBlock = first ? headingOf(first) : null;
      if (asBlock && !("area" in asBlock)) {
        for (const cell of row.slice(1)) place(cell, asBlock);
        continue;
      }

      if (columns.length === 0) continue;
      row.forEach((cell, i) => place(cell, columns[i]));
    }
  }

  out.unknownColumns = [...unknown];

  const spellingKey = (n: string | null | undefined) => normalise(n ?? "");
  for (const key of keyOrder) {
    const list = pending.get(key)!;
    const spellings = [...new Map(list.map((p) => [spellingKey(p.alloc.sheetName), p.alloc.sheetName ?? ""])).values()];
    if (spellings.length === 1) {
      // The same person on a line and in Holidays marked "half day" is one row: working
      // on that line, carrying the half-day marker — never two rows, never a holiday.
      const onLine = list.find((p) => p.alloc.status === "assigned" || p.alloc.status === "overtime");
      const halfOff = list.some((p) => p.alloc.status === "holiday" && isHalfDay({ sheet_tag: p.alloc.sheetTag }));
      if (onLine && halfOff) { out.matched.push({ ...onLine.alloc, sheetTag: "half day" }); continue; }
      out.matched.push(list[0].alloc);
      continue;
    }
    const choice = ctx.conflictChoice?.[key];
    const winner = choice ? list.find((p) => spellingKey(p.alloc.sheetName) === spellingKey(choice)) : undefined;
    if (!winner) {
      const emp = ctx.roster.find((e) => e.id === list[0].alloc.employeeId);
      out.conflicts.push({
        key, date: list[0].alloc.date, employeeId: list[0].alloc.employeeId,
        fullName: emp?.full_name ?? "", spellings,
      });
      continue;
    }
    out.matched.push(winner.alloc);
    // The other spellings are somebody else: back to the picker, never dropped.
    const done = new Set([spellingKey(winner.alloc.sheetName)]);
    for (const p of list) {
      const k = spellingKey(p.alloc.sheetName);
      if (done.has(k)) continue;
      done.add(k);
      out.unmatchedNames.push({
        name: p.alloc.sheetName ?? "", column: p.column, date: p.alloc.date, reason: "ambiguous",
        candidates: [],
      });
    }
  }

  const boardOf = new Map(ctx.roster.map((e) => [e.id, boardShiftFor(e.shift_group)]));
  const pointedAt = new Set([
    ...out.matched.map((m) => m.employeeId),
    ...out.unmatchedNames.filter((u) => u.reason === "otherShift").map((u) => u.candidates[0]?.id),
  ]);
  for (const id of pointedAt) {
    const board = id ? boardOf.get(id) : null;
    if (board === "Day" || board === "Night") out.crews[board] += 1;
  }
  return out;
}

/** One row the import is about to write. */
export interface ImportRow {
  on_date: string;
  shift: string;
  employee_id: string;
  area_id: string | null;
  status: AllocStatus;
  is_leader: boolean;
  sheet_name: string | null;
  sheet_start_time: string | null;
  sheet_tag: string | null;
}

/** Who holds a column on a day, as the board already has it. */
export interface StandingLeader {
  on_date: string;
  shift: string;
  employee_id: string;
  area_id: string | null;
}

/**
 * What a matched sheet becomes on the board.
 *
 * Two things are decided here rather than in the dialog, because both are rules about
 * the table and neither is about the file.
 *
 * **The rota is asked for every row.** The sheet says who was in, not whether they
 * were due in, and a range import is a month of different weekdays: a Friday night
 * imported from a company sheet is nobody's rota and has to be saved as overtime, or
 * it is paid as an ordinary night.
 *
 * **The leader's mark stays with the column.** The import used to write `area_id` and
 * say nothing about `is_leader`, so a sheet that moved the leader of Line 1 onto
 * Line 5 carried the mark into a column that already had one — see `keepsLeadership`.
 * Postgres refuses the whole statement, so a month of board failed on one square.
 */
export function rowsToImport(input: {
  matched: ImportedAllocation[];
  /** The rota, asked per person per date — the board's `useRotaCover`. */
  cover: (employeeId: string, date: string, shift: string) => RotaCover;
  /** The leaders already standing on the days being written. */
  leaders: StandingLeader[];
  /** Whose job is Team Leader. Each takes a column nobody leads — see `claimsLeadership`. */
  teamLeaders?: ReadonlySet<string>;
}): ImportRow[] {
  const key = (on_date: string, shift: string, employee_id: string) =>
    `${on_date}|${shift}|${employee_id}`;
  // Per day and per board: leading Line 1 on Friday says nothing about Saturday, and
  // nothing about the night board of the same date.
  const led = new Map(
    input.leaders.map((l) => [key(l.on_date, l.shift, l.employee_id), l.area_id ?? null]),
  );

  const rows = input.matched.map((m) => {
    const status = statusForPlacement(
      m.status,
      m.status,
      input.cover(m.employeeId, m.date, m.shift),
    );
    // Absence loses the column, exactly as a placement on the board does: they are not
    // at a place that day.
    const area_id = status === "assigned" || status === "overtime" ? m.areaId : null;
    const k = key(m.date, m.shift, m.employeeId);
    return {
      on_date: m.date,
      shift: m.shift,
      employee_id: m.employeeId,
      area_id,
      status,
      is_leader: keepsLeadership(
        led.has(k) ? { area_id: led.get(k) ?? null, is_leader: true } : null,
        { areaId: area_id, status },
      ),
      sheet_name: m.sheetName ?? null,
      sheet_start_time: m.sheetStartTime ?? null,
      sheet_tag: m.sheetTag ?? null,
    };
  });

  // A Team Leader the sheet puts on a line leads it when nobody else does. Taken
  // columns are the marks this import keeps plus the standing leaders it does not
  // touch; first come first served after that, so the index never sees two.
  if (input.teamLeaders?.size) {
    const col = (on_date: string, shift: string, area: string) => `${on_date}|${shift}|${area}`;
    const writing = new Set(rows.map((r) => key(r.on_date, r.shift, r.employee_id)));
    const taken = new Set<string>();
    for (const l of input.leaders) {
      if (l.area_id && !writing.has(key(l.on_date, l.shift, l.employee_id))) taken.add(col(l.on_date, l.shift, l.area_id));
    }
    for (const r of rows) if (r.is_leader && r.area_id) taken.add(col(r.on_date, r.shift, r.area_id));
    for (const r of rows) {
      if (r.is_leader || !r.area_id) continue;
      const c = col(r.on_date, r.shift, r.area_id);
      if (claimsLeadership({
        teamLeader: input.teamLeaders.has(r.employee_id),
        areaId: r.area_id, status: r.status, columnTaken: taken.has(c),
      })) {
        r.is_leader = true;
        taken.add(c);
      }
    }
  }
  return rows;
}

/** Every date from `from` to `to`, inclusive. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
