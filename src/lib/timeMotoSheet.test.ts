import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { parseTimeMotoWorkbook, parseHm, parseDmy, matchNames, settlementsFor, dropDaysNotWorkedYet, timeMotoIdsToFill, type TimeMotoRow, type TimeMotoParse } from "@/lib/timeMotoSheet";

const book = (rows: unknown[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Timesheet");
  return wb;
};

describe("parseHm", () => {
  it("reads hours and minutes", () => {
    expect(parseHm("8:30")).toBe(510);
    expect(parseHm("12:00")).toBe(720);
    expect(parseHm("07:45")).toBe(465);
  });

  it("keeps a negative balance negative", () => {
    // A short day is -1:15. Reading it as 75 minutes owed inverts somebody's balance.
    expect(parseHm("-1:15")).toBe(-75);
    expect(parseHm("-11:00")).toBe(-660);
  });

  it("reads an Excel time cell, which is a fraction of a day", () => {
    expect(parseHm(0.5)).toBe(720);
    expect(parseHm(0.25)).toBe(360);
  });

  it("says nothing rather than zero when the cell is empty", () => {
    expect(parseHm("")).toBeNull();
    expect(parseHm(null)).toBeNull();
    expect(parseHm("not a time")).toBeNull();
  });
});

describe("parseDmy", () => {
  it("reads the export's day-first dates", () => {
    expect(parseDmy("04/08/26", 2026)).toBe("2026-08-04");
    expect(parseDmy("4/8/2026", 2026)).toBe("2026-08-04");
    expect(parseDmy("04/08", 2026)).toBe("2026-08-04");
  });

  it("reads ISO before day-first", () => {
    // "2026-08-04" contains "26-08-04", which day-first reads as 2004.
    expect(parseDmy("2026-08-04", 2026)).toBe("2026-08-04");
  });

  it("returns null rather than inventing a day", () => {
    expect(parseDmy("Total", 2026)).toBeNull();
    expect(parseDmy("", 2026)).toBeNull();
  });
});

describe("parseTimeMotoWorkbook", () => {
  const HEADER = ["Name", "Date", "In", "Out", "Duration", "Balance", "Absence", "Remarks"];

  it("finds the header under the export's title rows", () => {
    const wb = book([
      ["TimeMoto Timesheet"],
      ["01/08/2026 - 31/08/2026"],
      [],
      HEADER,
      ["Ana Silva", "04/08/26", "06:00", "18:00", "12:00", "3:00", "", ""],
    ]);
    const p = parseTimeMotoWorkbook(wb, 2026);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ name: "Ana Silva", date: "2026-08-04", workedMinutes: 720, balanceMinutes: 180 });
  });

  it("carries the name down a block where the export leaves it blank", () => {
    const wb = book([
      HEADER,
      ["Ana Silva", "04/08/26", "06:00", "18:00", "12:00", "3:00", "", ""],
      ["", "05/08/26", "06:00", "14:00", "8:00", "-1:00", "", ""],
    ]);
    const p = parseTimeMotoWorkbook(wb, 2026);
    expect(p.rows).toHaveLength(2);
    expect(p.rows[1].name).toBe("Ana Silva");
    expect(p.rows[1].balanceMinutes).toBe(-60);
  });

  it("records an absence as zero worked, whatever the duration says", () => {
    const wb = book([
      HEADER,
      ["Ana Silva", "06/08/26", "", "", "11:00", "-11:00", "Sickness", "off"],
    ]);
    const p = parseTimeMotoWorkbook(wb, 2026);
    expect(p.rows[0]).toMatchObject({ absence: "Sickness", workedMinutes: 0, balanceMinutes: -660 });
  });

  it("skips a total line instead of importing it as a person", () => {
    const wb = book([
      HEADER,
      ["Ana Silva", "04/08/26", "06:00", "18:00", "12:00", "3:00", "", ""],
      ["Total", "", "", "", "12:00", "3:00", "", ""],
    ]);
    const p = parseTimeMotoWorkbook(wb, 2026);
    expect(p.rows).toHaveLength(1);
    expect(p.skipped.some((s) => s.reason.includes("total"))).toBe(true);
  });

  it("says so when it cannot find the columns at all", () => {
    // A file this parser does not understand must report that, not import nothing
    // quietly and look like an empty month.
    const p = parseTimeMotoWorkbook(book([["Something", "Else"], ["a", "b"]]), 2026);
    expect(p.rows).toHaveLength(0);
    expect(p.skipped[0].reason).toContain("No header row");
  });

  it("reports the headings it did not recognise", () => {
    const wb = book([
      [...HEADER, "Cost Centre"],
      ["Ana Silva", "04/08/26", "06:00", "18:00", "12:00", "3:00", "", "", "Packing"],
    ]);
    const p = parseTimeMotoWorkbook(wb, 2026);
    expect(p.ignoredColumns).toContain("Cost Centre");
    expect(p.columns["Duration"]).toBe("workedMinutes");
  });

  it("reports the range it covers", () => {
    const wb = book([
      HEADER,
      ["Ana Silva", "04/08/26", "", "", "8:00", "", "", ""],
      ["Ana Silva", "01/08/26", "", "", "8:00", "", "", ""],
    ]);
    const p = parseTimeMotoWorkbook(wb, 2026);
    expect(p.from).toBe("2026-08-01");
    expect(p.to).toBe("2026-08-04");
  });
});

describe("the real TimeMoto column names", () => {
  // Firstname and Lastname are separate columns in the export. A parser looking only
  // for "Name" finds no name column, fails the header hunt, and rejects the whole
  // file as unreadable — which is what the first version of this did.
  const REAL = ["Firstname", "Lastname", "Date", "Duration", "WorkSchedule", "Balance", "OvertimeAdjustment", "AbsenceName"];

  it("joins Firstname and Lastname into one person", () => {
    const p = parseTimeMotoWorkbook(book([
      REAL,
      ["Ana", "Silva", "04/08/26", "12:00", "8:00", "4:00", "0:00", ""],
    ]), 2026);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0].name).toBe("Ana Silva");
  });

  it("reads WorkSchedule and OvertimeAdjustment, which the table has columns for", () => {
    const p = parseTimeMotoWorkbook(book([
      REAL,
      ["Ana", "Silva", "04/08/26", "12:00", "8:00", "4:00", "-0:30", ""],
    ]), 2026);
    expect(p.rows[0].scheduledMinutes).toBe(480);
    expect(p.rows[0].overtimeAdjMinutes).toBe(-30);
  });

  it("reads AbsenceName and forces the day to zero worked", () => {
    const p = parseTimeMotoWorkbook(book([
      REAL,
      ["Ana", "Silva", "06/08/26", "11:00", "8:00", "-11:00", "0:00", "Sickness"],
    ]), 2026);
    expect(p.rows[0]).toMatchObject({ absence: "Sickness", workedMinutes: 0, balanceMinutes: -660 });
  });

  it("carries a surname-only blank down the block", () => {
    const p = parseTimeMotoWorkbook(book([
      REAL,
      ["Ana", "Silva", "04/08/26", "8:00", "8:00", "0:00", "", ""],
      ["", "", "05/08/26", "8:00", "8:00", "0:00", "", ""],
    ]), 2026);
    expect(p.rows.map((r) => r.name)).toEqual(["Ana Silva", "Ana Silva"]);
  });
});

describe("the export of a single person", () => {
  // The real file, exported on 12/08/2026 for one employee: no Lastname column at
  // all. TimeMoto knows who the report is for because you picked them on screen, so
  // it prints the given name and nothing else. Everything downstream therefore has
  // one word to identify a person by, which is the whole reason for the picker.
  const ONE = ["Firstname", "Date", "StartTime", "EndTime", "Breaks", "Duration", "WorkSchedule", "Balance", "OvertimeAdjustment", "AbsenceName", "Remarks"];

  it("reads a file whose only name column is Firstname", () => {
    const p = parseTimeMotoWorkbook(book([
      ONE,
      ["Daniel", "13/07/26", "5:45", "18:15", "", "12:30", "12:00", "0:30", "0:00", "", ""],
      ["Total", "", "", "", "", "12:30", "12:00", "0:30", "0:00", "", ""],
    ]), 2026);
    expect(p.rows).toHaveLength(1);
    expect(p.names).toEqual(["Daniel"]);
    expect(p.rows[0]).toMatchObject({ name: "Daniel", date: "2026-07-13", workedMinutes: 750, scheduledMinutes: 720 });
  });

  // The same file, 17/07 to 31/07. Three days booked as Vacation; on two of them the
  // person came in anyway, clocked 06:00–18:00 and 05:45–18:00, and TimeMoto put the
  // whole day in the balance. Zeroing "worked" on every absence day threw those
  // twenty-four hours away while the balance beside them still counted them.
  it("keeps the hours of a booked holiday the person clocked in on", () => {
    const p = parseTimeMotoWorkbook(book([
      ONE,
      ["Daniel", "17/07/26", "-", "-", "", "0:00", "12:00", "0:00", "0:00", "Vacation", ""],
      ["Daniel", "24/07/26", "6:00", "18:00", "", "12:00", "12:00", "12:00", "0:00", "Vacation", ""],
      ["Daniel", "31/07/26", "5:45", "18:00", "", "12:15", "12:00", "12:15", "0:00", "Vacation", ""],
    ]), 2026);
    expect(p.rows.map((r) => [r.date, r.absence, r.workedMinutes, r.balanceMinutes])).toEqual([
      ["2026-07-17", "Vacation", 0, 0],
      ["2026-07-24", "Vacation", 720, 720],
      ["2026-07-31", "Vacation", 735, 735],
    ]);
  });

  it("reads the export's dash as no punch, not as a time", () => {
    const p = parseTimeMotoWorkbook(book([
      ONE,
      ["Daniel", "17/07/26", "-", "-", "", "0:00", "12:00", "0:00", "0:00", "Vacation", ""],
    ]), 2026);
    expect(p.rows[0]).toMatchObject({ start: null, end: null });
  });

  it("still zeroes an absence day nobody clocked, whatever the duration says", () => {
    // TimeMoto can credit a holiday with the scheduled hours. Without punches those
    // are leave hours, not hours worked.
    const p = parseTimeMotoWorkbook(book([
      ONE,
      ["Daniel", "17/07/26", "-", "-", "", "12:00", "12:00", "0:00", "0:00", "Vacation", ""],
    ]), 2026);
    expect(p.rows[0].workedMinutes).toBe(0);
  });
});

describe("matchNames", () => {
  const ROSTER = [
    { id: "e1", full_name: "Marcio Carvalho" },
    { id: "e2", full_name: "Ana Silva" },
    { id: "e3", full_name: "Maria Souza" },
    { id: "e4", full_name: "Maria Costa" },
  ];

  it("matches a full name that appears once", () => {
    expect(matchNames(["Ana Silva"], ROSTER).matched).toEqual([{ name: "Ana Silva", employeeId: "e2" }]);
  });

  it("refuses a suffixed duplicate account", () => {
    // "Marcio Carvalho 1" is a real row in the export. Attaching it to Marcio
    // Carvalho would post somebody else's hours to his record.
    const r = matchNames(["Marcio Carvalho 1"], ROSTER);
    expect(r.matched).toEqual([]);
    expect(r.unmatched).toEqual([{ name: "Marcio Carvalho 1", reason: "unknown", candidates: [] }]);
  });

  it("refuses a first name two people share, and says who they are", () => {
    // The failure the screen used to report as "nobody on the payroll answers to
    // Daniel" when two people did. Handing back the candidates is what lets the
    // office say which one instead of being told to go away.
    const r = matchNames(["Maria"], ROSTER);
    expect(r.matched).toEqual([]);
    expect(r.unmatched[0]).toMatchObject({ name: "Maria", reason: "ambiguous" });
    expect(r.unmatched[0].candidates.map((c) => c.id)).toEqual(["e3", "e4"]);
  });

  it("takes a first name only one person answers to", () => {
    expect(matchNames(["Marcio"], ROSTER).matched[0].employeeId).toBe("e1");
  });

  it("settles an ambiguous name from a chosen assignment", () => {
    const r = matchNames(["Maria"], ROSTER, { Maria: "e4" });
    expect(r.matched).toEqual([{ name: "Maria", employeeId: "e4" }]);
    expect(r.unmatched).toEqual([]);
  });

  it("settles a name nobody answers to from a chosen assignment", () => {
    const r = matchNames(["Dan"], ROSTER, { Dan: "e2" });
    expect(r.matched).toEqual([{ name: "Dan", employeeId: "e2" }]);
  });

  it("ignores an assignment pointing at somebody off the roster", () => {
    // A remembered choice outlives the person who left. Honouring it would post
    // hours to an employee this import cannot even show, so it is dropped and the
    // name goes back to being asked about.
    const r = matchNames(["Maria"], ROSTER, { Maria: "gone" });
    expect(r.matched).toEqual([]);
    expect(r.unmatched[0].reason).toBe("ambiguous");
  });

  it("prefers the chosen assignment over a name the sheet could have matched itself", () => {
    // Two accounts, one person: the office says which, and that beats the automatic
    // read rather than fighting it.
    const r = matchNames(["Ana Silva"], ROSTER, { "Ana Silva": "e3" });
    expect(r.matched).toEqual([{ name: "Ana Silva", employeeId: "e3" }]);
  });
});

describe("matchNames — sheet_aliases", () => {
  const R = [
    { id: "a1", full_name: "Abner Silva", sheet_aliases: "Abner Alex Silva" },
    { id: "a2", full_name: "Wesley Jhony", sheet_aliases: "Wesley Paula" },
    { id: "a3", full_name: "Lucas Santos", sheet_aliases: "Lucas" },
    { id: "a4", full_name: "Lucas Bombo", sheet_aliases: "Lucas" },
  ];
  it("casa pelo alias quando o nome da folha é outro", () => {
    expect(matchNames(["Abner Alex Silva", "Wesley Paula"], R).matched).toEqual([
      { name: "Abner Alex Silva", employeeId: "a1" },
      { name: "Wesley Paula", employeeId: "a2" },
    ]);
  });
  it("um alias partilhado por duas pessoas fica por resolver, não é adivinhado", () => {
    const r = matchNames(["Lucas"], R);
    expect(r.matched).toEqual([]);
    expect(r.unmatched[0].reason).toBe("ambiguous");
  });
});

describe("settlementsFor — what a hand-made match leaves on the payroll record", () => {
  const roster = [
    { id: "e1", full_name: "Ezaquiel Silva", sheet_aliases: null },
    { id: "e2", full_name: "Jordan", sheet_aliases: "Jordan Welsh" },
    { id: "e3", full_name: "Wesley Jhony", sheet_aliases: "" },
  ];

  it("renames a record to the TimeMoto spelling and remembers the sheet name", () => {
    expect(settlementsFor({ "Ezequiel Santos": "e1" }, roster)).toEqual([
      { employeeId: "e1", sheet_aliases: "Ezequiel Santos", full_name: "Ezequiel Santos" },
    ]);
  });

  it("does nothing when the name and alias are already on the record", () => {
    const r = [{ id: "e5", full_name: "Ana Costa", sheet_aliases: "Ana Costa" }];
    expect(settlementsFor({ "Ana Costa": "e5" }, r)).toEqual([]);
  });

  it("a first-name record with a full-name alias is renamed to the TimeMoto name", () => {
    expect(settlementsFor({ "Jordan Welsh": "e2" }, roster)).toEqual([
      { employeeId: "e2", sheet_aliases: "Jordan Welsh", full_name: "Jordan Welsh" },
    ]);
  });

  it("a first name alone adds an alias but never renames", () => {
    expect(settlementsFor({ Wesley: "e3" }, roster)).toEqual([
      { employeeId: "e3", sheet_aliases: "Wesley" },
    ]);
  });

  it("does not rename onto a name another person already has", () => {
    const r = [...roster, { id: "e4", full_name: "Ezequiel Santos", sheet_aliases: null }];
    expect(settlementsFor({ "Ezequiel Santos": "e1" }, r)).toEqual([
      { employeeId: "e1", sheet_aliases: "Ezequiel Santos" },
    ]);
  });

  it("ignores a choice for someone no longer on the roster", () => {
    expect(settlementsFor({ "Anyone Here": "gone" }, roster)).toEqual([]);
  });
});

// O export do TimeMoto traz o período inteiro: os dias ainda por trabalhar vêm com o
// horário e zero trabalhado, e a My Attendance lia isso como falta (02/11: 165 pessoas
// "absent" de 3 a 8/11, e 36 h "short" a quem tinha 3 turnos pela frente).
describe("dropDaysNotWorkedYet", () => {
  const row = (date: string, over: Partial<TimeMotoRow> = {}): TimeMotoRow => ({
    name: "A", date, start: null, end: null, workedMinutes: 0, balanceMinutes: -720,
    absence: null, scheduledMinutes: 720, overtimeAdjMinutes: null, remarks: null, ...over,
  });
  const parse = (rows: TimeMotoRow[]): TimeMotoParse => ({
    rows, columns: {}, ignoredColumns: [], skipped: [], names: ["A"], from: "2026-10-12", to: "2026-11-08",
  });

  it("drops today and later when nothing was clocked", () => {
    const out = dropDaysNotWorkedYet(parse([row("2026-11-04"), row("2026-11-05")]), "2026-11-04");
    expect(out.rows).toEqual([]);
    expect(out.notWorkedYet).toBe(2);
  });

  it("keeps a past day with nothing clocked — that is a recorded absence", () => {
    const out = dropDaysNotWorkedYet(parse([row("2026-11-03")]), "2026-11-04");
    expect(out.rows).toHaveLength(1);
    expect(out.notWorkedYet).toBe(0);
  });

  it("keeps today when the person has clocked in, and leave booked ahead", () => {
    const out = dropDaysNotWorkedYet(parse([
      row("2026-11-04", { start: "06:01" }),
      row("2026-11-06", { absence: "Vacation" }),
    ]), "2026-11-04");
    expect(out.rows).toHaveLength(2);
    expect(out.notWorkedYet).toBe(0);
  });
});

/**
 * BLOCO 189 (19/12/2026): the TimeMoto user ID is the employee number. When the export
 * carries the "User ID" column it is read, carried down a person's block like the name,
 * matches people before any name does, and fills in the IDs people do not have yet.
 */
describe("the TimeMoto user ID in the timesheet", () => {
  const HEAD = ["UserId", "Firstname", "Lastname", "Date", "StartTime", "EndTime", "Duration"];

  it("is read and carried down the person's block", () => {
    const p = parseTimeMotoWorkbook(book([
      HEAD,
      ["482", "Rosana", "Cardozo", "13/07/26", "6:00", "18:00", "12:00"],
      ["", "", "", "14/07/26", "6:00", "18:00", "12:00"],
      ["62", "Abner Alex", "Silva", "13/07/26", "6:00", "14:00", "8:00"],
    ]), 2026);
    expect(p.columns.UserId).toBe("userId");
    expect(p.rows.map((r) => r.userId)).toEqual(["482", "482", "62"]);
    expect(p.userIdByName).toEqual({ "Rosana Cardozo": "482", "Abner Alex Silva": "62" });
  });

  it("is absent, and nothing changes, when the export has no such column", () => {
    const p = parseTimeMotoWorkbook(book([
      ["Firstname", "Lastname", "Date", "Duration"],
      ["Rosana", "Cardozo", "13/07/26", "12:00"],
    ]), 2026);
    expect(p.userIdByName).toBeUndefined();
    expect(p.rows[0].userId).toBeNull();
  });

  it("matches by ID before any name, so a different spelling still lands", () => {
    const roster = [
      { id: "a", full_name: "Abner Silva", timemoto_user_id: "62" },
      { id: "b", full_name: "Abner Alex Silva", timemoto_user_id: null },
    ];
    const m = matchNames(["Abner Alex Silva"], roster, {}, { "Abner Alex Silva": "62" });
    expect(m.matched).toEqual([{ name: "Abner Alex Silva", employeeId: "a" }]);
  });

  it("an office choice for the name still wins over the ID", () => {
    const roster = [
      { id: "a", full_name: "Abner Silva", timemoto_user_id: "62" },
      { id: "b", full_name: "Abner Alex Silva", timemoto_user_id: null },
    ];
    const m = matchNames(["Abner Alex Silva"], roster, { "Abner Alex Silva": "b" }, { "Abner Alex Silva": "62" });
    expect(m.matched).toEqual([{ name: "Abner Alex Silva", employeeId: "b" }]);
  });

  it("fills only people with no ID yet, once each", () => {
    const pairs = timeMotoIdsToFill(
      [{ name: "Rosana Cardozo", employeeId: "r" }, { name: "R Cardozo", employeeId: "r" }, { name: "Abner", employeeId: "a" }],
      { "Rosana Cardozo": "482", "R Cardozo": "482", Abner: "62" },
      [{ id: "r", timemoto_user_id: null }, { id: "a", timemoto_user_id: "62" }],
    );
    expect(pairs).toEqual([{ employee_id: "r", timemoto_id: "482" }]);
  });
});
