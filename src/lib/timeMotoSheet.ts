import * as XLSX from "xlsx";

/**
 * The TimeMoto timesheet export, read into days.
 *
 * Written without the file in hand, so it is deliberately forgiving about what the
 * columns are called and deliberately loud about what it could not find. A parser
 * that guesses a column wrong imports a thousand rows of confident nonsense; this one
 * reports the headings it recognised and the ones it did not, and the screen shows
 * that before anything is written.
 */

export interface TimeMotoRow {
  name: string;
  /** yyyy-mm-dd */
  date: string;
  start: string | null;
  end: string | null;
  /** Minutes actually worked. Zero on an absence day nobody clocked in on. */
  workedMinutes: number;
  /** Signed minutes against the contracted day: negative is short, positive is over. */
  balanceMinutes: number | null;
  /** Vacation, Sickness, Unpaid Leave — verbatim, so an unfamiliar one is visible. */
  absence: string | null;
  /** What the contract said the day should be. TimeMoto calls it WorkSchedule. */
  scheduledMinutes: number | null;
  /** A manual correction the office made to overtime, kept apart from the clocked time. */
  overtimeAdjMinutes: number | null;
  remarks: string | null;
  /**
   * The person's TimeMoto user ID, when the export carries the column (BLOCO 189: the
   * ID is the employee number). The timesheet the office downloads by default does
   * not; add "User ID" to its columns in TimeMoto and every import reads it.
   */
  userId?: string | null;
}

export interface TimeMotoParse {
  rows: TimeMotoRow[];
  /** Heading → the field it was read as, for the preview. */
  columns: Record<string, string>;
  /** Headings present in the file that mean nothing to this parser. */
  ignoredColumns: string[];
  /** Rows skipped, with why — a total line, a blank, an unreadable date. */
  skipped: { row: number; reason: string }[];
  names: string[];
  /** The TimeMoto user ID each name carries in the file, for the names that have one. */
  userIdByName?: Record<string, string>;
  from: string | null;
  to: string | null;
  /** Days left out because they had not been worked yet when the file was exported. */
  notWorkedYet?: number;
}

/** Every spelling of a column this parser answers to. */
const FIELDS: { field: keyof TimeMotoRow | "firstname" | "lastname" | "ignore"; aliases: string[] }[] = [
  // The TimeMoto user ID. "User ID No." is what TimeMoto's own users list calls it.
  { field: "userId", aliases: ["userid", "user id", "user id no.", "user id no", "user no", "user no.", "employee id", "employeeid", "timemoto id"] },
  { field: "name", aliases: ["name", "employee", "employee name", "full name", "user", "person"] },
  // TimeMoto splits the person across two columns. Without these the header hunt
  // finds no name at all and the whole file is rejected as unreadable.
  { field: "firstname", aliases: ["firstname", "first name", "given name"] },
  { field: "lastname", aliases: ["lastname", "last name", "surname", "family name"] },
  { field: "date", aliases: ["date", "day", "work date"] },
  // `StartTime` / `EndTime` are what the real export calls them. Without those two the
  // punches were never read, so every import stored a day with no clock times at all.
  { field: "start", aliases: ["in", "start", "start time", "starttime", "clock in", "first in"] },
  { field: "end", aliases: ["out", "end", "end time", "endtime", "clock out", "last out"] },
  { field: "workedMinutes", aliases: ["duration", "worked", "worked hours", "hours", "total", "actual"] },
  { field: "balanceMinutes", aliases: ["balance", "saldo", "overtime", "difference", "diff"] },
  { field: "absence", aliases: ["absence", "absence name", "absencename", "leave", "leave type", "type", "reason"] },
  { field: "scheduledMinutes", aliases: ["workschedule", "work schedule", "scheduled", "planned", "contract"] },
  { field: "overtimeAdjMinutes", aliases: ["overtimeadjustment", "overtime adjustment", "adjustment", "ot adjustment"] },
  { field: "remarks", aliases: ["remarks", "remark", "note", "notes", "comment"] },
];

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** A row that totals or separates rather than reporting a day. */
const NOT_A_PERSON = /^(total|totals|subtotal|grand total|sum|—|-)$/i;

/**
 * `8:30`, `-1:15`, `07:45`, or a fraction of a day from a real Excel time cell.
 *
 * Negative matters: TimeMoto reports a short day as `-1:15`, and reading that as
 * seventy-five minutes owed rather than owing inverts somebody's balance.
 */
export function parseHm(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") {
    // Excel stores a time as a fraction of a day. Anything under 2 is a duration,
    // not a count of minutes somebody typed.
    if (Math.abs(value) < 2) return Math.round(value * 24 * 60);
    return Math.round(value);
  }
  const raw = String(value).trim();
  const m = raw.match(/^(-)?(\d{1,3}):([0-5]?\d)$/);
  if (m) {
    const mins = Number(m[2]) * 60 + Number(m[3]);
    return m[1] ? -mins : mins;
  }
  const plain = Number(raw.replace(",", "."));
  if (!Number.isNaN(plain)) return Math.round(plain * 60);
  return null;
}

/** A clock time as the export wrote it, or null. The export writes `-` for no punch. */
function punch(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  return raw && raw !== "-" ? raw : null;
}

/** `04/08/26`, `4/8/2026`, `2026-08-04`, or an Excel date cell. */
export function parseDmy(value: unknown, fallbackYear: number): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  }
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[0];
  const dmy = raw.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?/);
  if (dmy) {
    const d = Number(dmy[1]);
    const mo = Number(dmy[2]);
    let y = dmy[3] ? Number(dmy[3]) : fallbackYear;
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
      return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  return null;
}

export function parseTimeMotoWorkbook(wb: XLSX.WorkBook, fallbackYear: number): TimeMotoParse {
  const out: TimeMotoParse = {
    rows: [], columns: {}, ignoredColumns: [], skipped: [], names: [], from: null, to: null,
  };
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return out;

  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, raw: false, dateNF: "yyyy-mm-dd" });

  // The header is the first row that names both somebody and a date — TimeMoto puts
  // a title and a date range above it, and taking row 1 blindly read those as data.
  let headerAt = -1;
  let map: Record<number, string> = {};
  for (let i = 0; i < Math.min(grid.length, 15); i++) {
    const cells = (grid[i] ?? []).map(norm);
    const found: Record<number, string> = {};
    cells.forEach((c, idx) => {
      if (!c) return;
      const hit = FIELDS.find((f) => f.aliases.includes(c));
      if (hit) found[idx] = hit.field as string;
    });
    const fields = Object.values(found);
    const hasName = fields.includes("name") || fields.includes("firstname");
    if (hasName && fields.includes("date")) {
      headerAt = i;
      map = found;
      (grid[i] ?? []).forEach((c, idx) => {
        const label = String(c ?? "").trim();
        if (!label) return;
        if (found[idx]) out.columns[label] = found[idx];
        else out.ignoredColumns.push(label);
      });
      break;
    }
  }
  if (headerAt === -1) {
    out.skipped.push({ row: 0, reason: "No header row with both a name and a date column" });
    return out;
  }

  const names = new Set<string>();
  const userIdByName: Record<string, string> = {};
  // TimeMoto repeats the person only on their first line and leaves it blank after,
  // so the last name seen carries down the block — and their user ID with it.
  let carriedName = "";
  let carriedId: string | null = null;

  for (let i = headerAt + 1; i < grid.length; i++) {
    const cells = grid[i] ?? [];
    const get = (field: string) => {
      const idx = Object.keys(map).find((k) => map[Number(k)] === field);
      return idx === undefined ? undefined : cells[Number(idx)];
    };

    // One column or two, joined here so everything downstream sees a single name.
    const rawName = (String(get("name") ?? "").trim()
      || [get("firstname"), get("lastname")].map((v) => String(v ?? "").trim()).filter(Boolean).join(" ")).trim();
    if (rawName && NOT_A_PERSON.test(rawName)) { out.skipped.push({ row: i + 1, reason: `"${rawName}" is a total, not a person` }); continue; }
    const rawId = String(get("userId") ?? "").trim().replace(/\.0+$/, "");
    if (rawName) { carriedName = rawName; carriedId = null; }
    if (rawId && /^[0-9A-Za-z-]{1,20}$/.test(rawId)) carriedId = rawId;
    if (!carriedName) continue;

    const date = parseDmy(get("date"), fallbackYear);
    if (!date) {
      if (cells.some((c) => String(c ?? "").trim())) out.skipped.push({ row: i + 1, reason: "no readable date" });
      continue;
    }

    const absence = String(get("absence") ?? "").trim() || null;
    const worked = parseHm(get("workedMinutes"));
    const start = punch(get("start"));
    const end = punch(get("end"));
    out.rows.push({
      name: carriedName,
      date,
      start,
      end,
      // An absence day nobody clocked is zero worked, whatever the duration column
      // holds — TimeMoto can credit leave with the scheduled hours. A day booked as
      // Vacation that somebody clocked in and out of was worked: the export shows
      // 06:00–18:00 against a Vacation day, and the balance beside it counts all twelve.
      workedMinutes: absence && !(start && end) ? 0 : Math.max(0, worked ?? 0),
      balanceMinutes: parseHm(get("balanceMinutes")),
      absence,
      scheduledMinutes: parseHm(get("scheduledMinutes")),
      overtimeAdjMinutes: parseHm(get("overtimeAdjMinutes")),
      remarks: String(get("remarks") ?? "").trim() || null,
      userId: carriedId,
    });
    names.add(carriedName);
    if (carriedId) userIdByName[carriedName] = carriedId;
    if (!out.from || date < out.from) out.from = date;
    if (!out.to || date > out.to) out.to = date;
  }

  out.names = [...names].sort();
  if (Object.keys(userIdByName).length) out.userIdByName = userIdByName;
  return out;
}

export interface UnsettledName {
  name: string;
  /** `ambiguous`: more than one person answers to it. `unknown`: nobody does. */
  reason: "ambiguous" | "unknown";
  /** Who it could be, for the picker. Empty when nobody on the payroll answers to it. */
  candidates: { id: string; full_name: string }[];
}

export interface NameMatch {
  matched: { name: string; employeeId: string }[];
  unmatched: UnsettledName[];
}

/**
 * Timesheet names against the payroll.
 *
 * The same rule the headcount import uses, and for the same reason: a full name that
 * appears once wins, a first name wins only when one person answers to it, and
 * anything else is handed back rather than guessed. "Marcio Carvalho 1" is a real
 * example — a duplicate account with a suffix, which no amount of cleverness should
 * silently attach to Marcio Carvalho.
 *
 * What it hands back matters as much as what it matches. A TimeMoto export for one
 * person has a Firstname column and no Lastname — the report knows who it is for
 * because somebody picked them on screen, and prints "Daniel". Two Daniels on the
 * payroll and this refuses, correctly; the fix is not to guess but to say WHICH two,
 * so the office can settle it and the hours can land. `assigned` is that answer,
 * keyed by the name as the sheet spells it, and it is honoured over the automatic
 * read — one person with two accounts is a thing the office knows and this does not.
 */
export function matchNames(
  names: string[],
  roster: { id: string; full_name: string; sheet_aliases?: string | null; timemoto_user_id?: string | null }[],
  assigned: Record<string, string> = {},
  userIdByName: Record<string, string> = {},
): NameMatch {
  const clean = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const onRoster = new Map(roster.map((e) => [e.id, e]));
  const byFull = new Map<string, { id: string; full_name: string }[]>();
  const byAlias = new Map<string, { id: string; full_name: string }[]>();
  const byFirst = new Map<string, { id: string; full_name: string }[]>();
  for (const e of roster) {
    const full = clean(e.full_name);
    const first = full.split(" ")[0];
    if (!byFull.has(full)) byFull.set(full, []);
    byFull.get(full)!.push(e);
    if (!byFirst.has(first)) byFirst.set(first, []);
    byFirst.get(first)!.push(e);
    // The names the sheet is known to use for this person, set on the record in the
    // headcount's employee list (`sheet_aliases`, comma-separated). Read before the
    // first name, so "Abner Alex Silva" reaches Abner Silva without a guess.
    for (const raw of (e.sheet_aliases ?? "").split(",")) {
      const alias = clean(raw);
      if (!alias) continue;
      if (!byAlias.has(alias)) byAlias.set(alias, []);
      if (!byAlias.get(alias)!.some((x) => x.id === e.id)) byAlias.get(alias)!.push(e);
    }
  }
  // The TimeMoto user ID decides before any name does (BLOCO 189): it is the number,
  // and two spellings of one person carry the same one.
  const idKey = (v: string) => v.trim().toUpperCase().replace(/^0+(?=\d)/, "");
  const byTimeMotoId = new Map<string, { id: string; full_name: string }>();
  for (const e of roster) if (e.timemoto_user_id?.trim()) byTimeMotoId.set(idKey(e.timemoto_user_id), e);
  const matched: { name: string; employeeId: string }[] = [];
  const unmatched: UnsettledName[] = [];
  for (const n of names) {
    const fileId = userIdByName[n];
    const byId = fileId ? byTimeMotoId.get(idKey(fileId)) : undefined;
    if (byId && !assigned[n]) { matched.push({ name: n, employeeId: byId.id }); continue; }
    // A choice made for somebody who has since left the payroll is dropped rather
    // than honoured: it would post hours to a record this screen cannot even show.
    const chosen = assigned[n];
    if (chosen && onRoster.has(chosen)) { matched.push({ name: n, employeeId: chosen }); continue; }

    const c = clean(n);
    const full = byFull.get(c);
    if (full?.length === 1) { matched.push({ name: n, employeeId: full[0].id }); continue; }
    if (full && full.length > 1) { unmatched.push({ name: n, reason: "ambiguous", candidates: full }); continue; }
    const alias = byAlias.get(c);
    if (alias?.length === 1) { matched.push({ name: n, employeeId: alias[0].id }); continue; }
    if (alias && alias.length > 1) { unmatched.push({ name: n, reason: "ambiguous", candidates: alias }); continue; }
    const first = byFirst.get(c);
    if (first?.length === 1) { matched.push({ name: n, employeeId: first[0].id }); continue; }
    if (first && first.length > 1) { unmatched.push({ name: n, reason: "ambiguous", candidates: first }); continue; }
    unmatched.push({ name: n, reason: "unknown", candidates: [] });
  }
  return { matched, unmatched };
}

/**
 * Leave out the days the file lists before they happened.
 *
 * TimeMoto exports the whole period: a day still to come is there with its schedule and
 * nothing worked, which is exactly what a day somebody missed looks like. Imported, it
 * reads as an absence — the import of 02/11/2026 marked 165 people absent from 3 to
 * 8 November, and put 36 h "short" on anybody with three shifts still ahead. From today
 * on, a day with no clock-in and no absence is a plan, not a record; the import after
 * the day brings the real one. A past day with nothing clocked stays: that IS a record.
 */
export function dropDaysNotWorkedYet(parse: TimeMotoParse, today: string): TimeMotoParse {
  const notYet = (r: TimeMotoRow) => r.date >= today && r.workedMinutes === 0 && !r.absence && !r.start && !r.end;
  const rows = parse.rows.filter((r) => !notYet(r));
  return { ...parse, rows, notWorkedYet: parse.rows.length - rows.length };
}

/** A row of the clock import, after the sheet names have been resolved to people. */
export interface ClockRow {
  employee_id: string;
  on_date: string;
  worked_minutes: number | null;
  balance_minutes: number | null;
  scheduled_minutes: number | null;
  overtime_adj_minutes: number | null;
  start_time: string | null;
  end_time: string | null;
  absence_name: string | null;
  remarks: string | null;
  source: string;
}

/**
 * One row per person per day, however many times the sheet named them.
 *
 * The sheet is matched by NAME and the match is a `Map<name, employeeId>`, so nothing
 * stopped two spellings of one person — "J. Silva" and "Joao Silva" — resolving to the
 * same id. Two rows for the same `(employee_id, on_date)` then reached an upsert keyed
 * on exactly that pair, and Postgres refused the whole import with "ON CONFLICT DO
 * UPDATE command cannot affect row a second time". The import failed entirely, and the
 * message named nobody.
 *
 * The minutes are SUMMED, because two entries for one person on one day is what a
 * split shift looks like coming out of this sheet — someone who clocked out for an
 * appointment and back in. Dropping the second would quietly shorten their day.
 *
 * The times are the outer edges: earliest in, latest out. The texts join, so whatever
 * the office wrote on either entry survives.
 */
export function mergeClockRowsPerDay(rows: ReadonlyArray<ClockRow>): ClockRow[] {
  const by = new Map<string, ClockRow>();
  const addMins = (a: number | null, b: number | null) =>
    a === null && b === null ? null : (a ?? 0) + (b ?? 0);
  const joinText = (a: string | null, b: string | null) => {
    const parts = [a, b].map((v) => (v ?? "").trim()).filter(Boolean);
    const unique = [...new Set(parts)];
    return unique.length ? unique.join(" · ") : null;
  };

  for (const r of rows) {
    const key = `${r.employee_id}|${r.on_date}`;
    const cur = by.get(key);
    if (!cur) { by.set(key, { ...r }); continue; }
    by.set(key, {
      ...cur,
      worked_minutes: addMins(cur.worked_minutes, r.worked_minutes),
      balance_minutes: addMins(cur.balance_minutes, r.balance_minutes),
      overtime_adj_minutes: addMins(cur.overtime_adj_minutes, r.overtime_adj_minutes),
      // NOT summed: what the contract said the day should be is a property of the day,
      // not of how many times somebody passed the door. Doubling it would turn a split
      // shift into a day owed twice over.
      scheduled_minutes: cur.scheduled_minutes ?? r.scheduled_minutes,
      start_time: [cur.start_time, r.start_time].filter(Boolean).sort()[0] ?? null,
      end_time: [cur.end_time, r.end_time].filter(Boolean).sort().slice(-1)[0] ?? null,
      absence_name: joinText(cur.absence_name, r.absence_name),
      remarks: joinText(cur.remarks, r.remarks),
    });
  }
  return [...by.values()];
}

/**
 * The payroll record changes a hand-made match should leave behind, so the next import
 * matches by itself and nobody has to pick the same person again.
 *
 * - The sheet's spelling is added to `sheet_aliases`, so the name matches on the next
 *   import on any device (the browser's memory of the choice does not travel).
 * - When the sheet gives a full name (two or more words) and the record's name is
 *   different, the record takes the sheet's spelling, so the system's name is the
 *   TimeMoto one. A first name alone never renames anybody.
 *
 * Returns only what changes. A name already present (in any casing or spacing) is not
 * added twice, and a rename that would give two people the same name is not made.
 */
export function settlementsFor(
  assigned: Record<string, string>,
  roster: { id: string; full_name: string; sheet_aliases?: string | null }[],
): { employeeId: string; sheet_aliases: string; full_name?: string }[] {
  const clean = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const byId = new Map(roster.map((e) => [e.id, e]));
  const takenNames = new Set(roster.map((e) => clean(e.full_name)));
  const out: { employeeId: string; sheet_aliases: string; full_name?: string }[] = [];
  for (const [sheetName, employeeId] of Object.entries(assigned)) {
    const e = byId.get(employeeId);
    if (!e) continue;
    const aliases = (e.sheet_aliases ?? "").split(",").map((a) => a.trim()).filter(Boolean);
    const sheetClean = clean(sheetName);
    if (!sheetClean) continue;
    const hasAlias = aliases.some((a) => clean(a) === sheetClean);
    const nextAliases = hasAlias ? aliases : [...aliases, sheetName.trim()];
    const wantsRename = sheetName.trim().split(/\s+/).length >= 2
      && clean(e.full_name) !== sheetClean
      && !takenNames.has(sheetClean);
    if (!hasAlias || wantsRename) {
      out.push({
        employeeId,
        sheet_aliases: nextAliases.join(", "),
        ...(wantsRename ? { full_name: sheetName.trim() } : {}),
      });
      if (wantsRename) {
        takenNames.delete(clean(e.full_name));
        takenNames.add(sheetClean);
      }
    }
  }
  return out;
}

/**
 * The TimeMoto IDs an import can fill in (BLOCO 189): for each settled name whose row
 * carried an ID, the person it settled on — only those with no ID yet. The database
 * (`attendance_fill_timemoto_ids`) checks again and refuses anything else.
 */
export function timeMotoIdsToFill(
  matched: { name: string; employeeId: string }[],
  userIdByName: Record<string, string>,
  roster: { id: string; timemoto_user_id?: string | null }[],
): { employee_id: string; timemoto_id: string }[] {
  const hasId = new Set(roster.filter((e) => e.timemoto_user_id?.trim()).map((e) => e.id));
  const out = new Map<string, string>();
  for (const m of matched) {
    const id = userIdByName[m.name];
    if (!id || hasId.has(m.employeeId) || out.has(m.employeeId)) continue;
    out.set(m.employeeId, id);
  }
  return [...out].map(([employee_id, timemoto_id]) => ({ employee_id, timemoto_id }));
}
