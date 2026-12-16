import { describe, it, expect } from "vitest";
import {
  summaryCrewRows,
  buildClose, closeTotals, closeToCsvRows, CLOSE_HEADERS, closeCrews, filterByCrew, NO_CREW,
  closeDepartments, filterClose, departmentLabel, NO_DEPARTMENT, countDaysAway, pickClosePeriod,
  searchClose, closeLineOptions, NO_LINE,
  type ClosePersonInput,
} from "@/lib/financeClose";

/** 13/07–09/08/2026: the period this file was written against, 28 days. */
const PERIOD = { from: "2026-07-13", to: "2026-08-09" };

const person = (over: Partial<ClosePersonInput> = {}): ClosePersonInput => ({
  employeeId: "e1", name: "Ana Silva", department: "Production", shift: "Day", partDayHours: 0,
  patternName: null, patternDays: null, shiftsWorked: 0, shiftsHoliday: 0, plannedDates: null,
  openingBalanceMin: 0, clockedBalanceMin: 0, payrollOtHours: 0, absences: {}, daysPresent: 0, ...over,
});

describe("buildClose", () => {
  it("turns clocked minutes into hours", () => {
    expect(buildClose([person({ clockedBalanceMin: 450 })], PERIOD.from, PERIOD.to)[0].clockedOtHours).toBe(7.5);
    expect(buildClose([person({ clockedBalanceMin: -90 })], PERIOD.from, PERIOD.to)[0].clockedOtHours).toBe(-1.5);
  });

  it("reports the gap rather than a merged total", () => {
    // The whole point: 604 and 404 must not become one number.
    const r = buildClose([person({ clockedBalanceMin: 60 * 404, payrollOtHours: 604 })], PERIOD.from, PERIOD.to)[0];
    expect(r.clockedOtHours).toBe(404);
    expect(r.payrollOtHours).toBe(604);
    expect(r.deltaHours).toBe(200);
  });

  describe("a surplus covers a shortfall inside the same period", () => {
    // The contract is a four-day, forty-four hour week and hours are not settled week
    // by week. The pay period is twenty-eight days, so forty hours in week one and
    // fifty-two in week two both fall inside it: the second week pays back the first.
    it("pays only what is left once the shortfall is covered", () => {
      // −4 in one week (40 against 44), +8 in another (52 against 44).
      const r = buildClose([person({ clockedBalanceMin: 4 * 60 })], PERIOD.from, PERIOD.to)[0];
      expect(r.clockedOtHours).toBe(4);
      expect(r.overtimeHours).toBe(4);
      expect(r.owedHours).toBe(0);
    });

    it("reports a period that ends short as hours deducted, not as negative overtime", () => {
      // 40 then 48 is four hours short over the fortnight. The screen used to show
      // this as "Clocked OT −4.00", which reads as overtime and is not.
      const r = buildClose([person({ clockedBalanceMin: -4 * 60 })], PERIOD.from, PERIOD.to)[0];
      expect(r.clockedOtHours).toBe(-4);
      expect(r.overtimeHours).toBe(0);
      expect(r.owedHours).toBe(4);
    });

    it("measures a payroll claim against overtime paid, not against the balance", () => {
      // Somebody who ended four hours short earned nothing. A payroll claim of 4 h is
      // four unsupported hours, not a figure that agrees with a −4 balance.
      const r = buildClose([person({ clockedBalanceMin: -4 * 60, payrollOtHours: 4 })], PERIOD.from, PERIOD.to)[0];
      expect(r.overtimeHours).toBe(0);
      expect(r.deltaHours).toBe(4);
    });

    it("starts each period at zero, because the one before it was settled", () => {
      // Nothing carries in. A deficit already deducted from the previous period's pay
      // must not be deducted again out of this period's overtime.
      const r = buildClose([person({ clockedBalanceMin: 6 * 60 })], PERIOD.from, PERIOD.to)[0];
      expect(r.overtimeHours).toBe(6);
    });
  });

  it("leaves the gap unstated when only one side reported", () => {
    // A missing figure is not a zero. "0" would read as "the two agree", which is
    // the one thing it does not mean.
    expect(buildClose([person({ clockedBalanceMin: null, payrollOtHours: 12 })], PERIOD.from, PERIOD.to)[0].deltaHours).toBeNull();
    expect(buildClose([person({ clockedBalanceMin: 600, payrollOtHours: null })], PERIOD.from, PERIOD.to)[0].deltaHours).toBeNull();
  });

  it("folds the two sources' spellings into one word each", () => {
    // TimeMoto says Vacation and Sickness; the manual marks say holiday and sick.
    const r = buildClose([person({
      absences: { Sickness: 2, sick: 1, Vacation: 3, holiday: 1, "Unpaid Leave": 2, "Jury Service": 1 },
    })], PERIOD.from, PERIOD.to)[0];
    expect(r.sick).toBe(3);
    expect(r.holiday).toBe(4);
    expect(r.unpaid).toBe(2);
    expect(r.otherAbsence).toBe(1);
  });

  it("puts the biggest disagreement at the top, either direction", () => {
    const rows = buildClose([
      person({ employeeId: "a", name: "Small", clockedBalanceMin: 60, payrollOtHours: 2 }),
      person({ employeeId: "b", name: "Big under", clockedBalanceMin: 60 * 50, payrollOtHours: 10 }),
      person({ employeeId: "c", name: "Agrees", clockedBalanceMin: 60 * 5, payrollOtHours: 5 }),
    ], PERIOD.from, PERIOD.to);
    expect(rows[0].name).toBe("Big under");
    expect(rows[0].deltaHours).toBe(-40);
    expect(rows[2].name).toBe("Agrees");
  });
});

describe("closeTotals", () => {
  it("counts the people whose two sides cannot be compared", () => {
    const rows = buildClose([
      person({ employeeId: "a", clockedBalanceMin: 60, payrollOtHours: 1 }),
      person({ employeeId: "b", name: "No clock", clockedBalanceMin: null, payrollOtHours: 8 }),
      person({ employeeId: "c", name: "No payroll", clockedBalanceMin: 120, payrollOtHours: null }),
    ], PERIOD.from, PERIOD.to);
    expect(closeTotals(rows).unreconciled).toBe(2);
  });

  it("sums each side separately and never merges them", () => {
    const rows = buildClose([
      person({ employeeId: "a", clockedBalanceMin: 60 * 10, payrollOtHours: 15 }),
      person({ employeeId: "b", clockedBalanceMin: 60 * 4, payrollOtHours: 4 }),
    ], PERIOD.from, PERIOD.to);
    const t = closeTotals(rows);
    expect(t.clockedOtHours).toBe(14);
    expect(t.payrollOtHours).toBe(19);
    expect(t.deltaHours).toBe(5);
    expect(t.people).toBe(2);
  });
});

describe("the export finance receives", () => {
  it("has a column for every header", () => {
    const rows = buildClose([person({ clockedBalanceMin: 90, payrollOtHours: 2, daysPresent: 4 })], PERIOD.from, PERIOD.to);
    expect(closeToCsvRows(rows)[0]).toHaveLength(CLOSE_HEADERS.length);
  });

  it("leaves a cell blank rather than writing a zero nobody reported", () => {
    const rows = buildClose([person({ clockedBalanceMin: null, payrollOtHours: null })], PERIOD.from, PERIOD.to);
    const [row] = closeToCsvRows(rows);
    // Opening is known — it is zero, not missing — so it stays a number. Everything
    // downstream of the clocks is blank, because nothing was reported to derive it.
    //
    // Found by header name rather than by a hard-coded index: adding the Shift column
    // shifted every one of these by one, and a test that knows the position of
    // "Opening bank" only tells you the count changed, not what moved.
    const at = (header: string) => row[CLOSE_HEADERS.indexOf(header)];
    expect(at("Opening bank (h)")).toBe(0);
    for (const h of [
      "Period balance (h)", "Closing bank (h)", "Overtime paid (h)",
      "Hours owed (h)", "Payroll OT (h)", "Delta (h)",
    ]) expect(at(h)).toBe("");
  });

  it("names the shift beside the person", () => {
    const [day] = closeToCsvRows(buildClose([person({ shift: "Night" })], PERIOD.from, PERIOD.to));
    expect(day[CLOSE_HEADERS.indexOf("Shift")]).toBe("Night");
    // Nobody's crew on file is blank, not a guess at "Day".
    const [none] = closeToCsvRows(buildClose([person({ shift: null })], PERIOD.from, PERIOD.to));
    expect(none[CLOSE_HEADERS.indexOf("Shift")]).toBe("");
  });
});

describe("closeTotals across people", () => {
  it("never nets one person's shortfall against another's overtime", () => {
    // They are paid separately and owe separately. Netting would show a factory in
    // balance while one person is owed ten hours and another owes ten.
    const t = closeTotals(buildClose([
      person({ employeeId: "a", clockedBalanceMin: 10 * 60 }),
      person({ employeeId: "b", clockedBalanceMin: -10 * 60 }),
    ], PERIOD.from, PERIOD.to));
    expect(t.overtimeHours).toBe(10);
    expect(t.owedHours).toBe(10);
    expect(t.clockedOtHours).toBe(0);
  });
});

describe("each period settles on its own", () => {
  // Carrying the bank into what is PAID was the earlier instruction and is not the one
  // in force. Both readings have been built; this is the difference between them.
  //
  // Nothing ever cleared the bank — `overtime_entries` has never been keyed for a single
  // period — so `opening + period` re-paid every earlier period inside this one. On the
  // August 2026 close the Weekend crew read 1195.55 h of overtime against the 515.23 h
  // the period itself accrued, June's and July's hours arriving a second time.
  it("pays the period's own balance, not the bank stacked on top of it", () => {
    // Josimar Inocente's August close: 144.27 h banked from June and July, 12.70 h
    // earned in August. Twelve hours and forty-two minutes to pay, not a hundred and
    // fifty-seven.
    const r = buildClose([person({
      openingBalanceMin: Math.round(144.27 * 60), clockedBalanceMin: 12.7 * 60,
    })], PERIOD.from, PERIOD.to)[0];
    expect(r.clockedOtHours).toBe(12.7);
    expect(r.overtimeHours).toBe(12.7);
  });

  it("does not deduct a carried shortfall from this period's overtime", () => {
    // Sixteen hours down when the period opened, twelve up inside it. The bank reading
    // paid nothing here; the period settles, so the twelve are earned and the earlier
    // shortfall belongs to the period it happened in.
    const r = buildClose([person({ openingBalanceMin: -16 * 60, clockedBalanceMin: 12 * 60 })], PERIOD.from, PERIOD.to)[0];
    expect(r.clockedOtHours).toBe(12);
    expect(r.overtimeHours).toBe(12);
    expect(r.owedHours).toBe(0);
  });

  it("deducts only what this period itself ended short", () => {
    const r = buildClose([person({ openingBalanceMin: 20 * 60, clockedBalanceMin: -5 * 60 })], PERIOD.from, PERIOD.to)[0];
    expect(r.overtimeHours).toBe(0);
    expect(r.owedHours).toBe(5);
  });

  it("still reports the bank, which is the history and not the pay", () => {
    // Opening and closing stay on the row. They are how somebody sees that a person
    // paid five hours this period is still fifty down since June — a fact worth
    // reading, and not a deduction.
    const r = buildClose([person({ openingBalanceMin: -16 * 60, clockedBalanceMin: 12 * 60 })], PERIOD.from, PERIOD.to)[0];
    expect(r.openingHours).toBe(-16);
    expect(r.closingHours).toBe(-4);
  });

  it("measures the payroll claim against the period, not against the bank", () => {
    // Twelve hours earned in the period and twelve keyed by the office agree. Measured
    // against a bank still four hours down, the same pair read as a twelve-hour gap.
    const r = buildClose([person({
      openingBalanceMin: -16 * 60, clockedBalanceMin: 12 * 60, payrollOtHours: 12,
    })], PERIOD.from, PERIOD.to)[0];
    expect(r.deltaHours).toBe(0);
  });

  it("treats a missing history as zero without calling it settled", () => {
    const r = buildClose([person({ openingBalanceMin: null, clockedBalanceMin: 6 * 60 })], PERIOD.from, PERIOD.to)[0];
    expect(r.openingHours).toBe(0);
    expect(r.overtimeHours).toBe(6);
  });
});

describe("the board's answer, carried in the same row", () => {
  // Mon–Thu over 13/07–09/08 is sixteen shifts. The contract is 16 × 11 h = 176 h.
  const monThu = { patternName: "Mon–Thu days", patternDays: [1, 2, 3, 4] };

  it("counts what the rota called for across the period", () => {
    const [r] = buildClose([person({ ...monThu, shiftsWorked: 16 })], PERIOD.from, PERIOD.to);
    expect(r.shiftsDue).toBe(16);
    expect(r.shiftBalance).toBe(0);
  });

  it("takes booked holiday off what was owed, and nothing else", () => {
    // Only holiday reduces the requirement — the rule agreed, and not this file's to
    // change. Sickness and unpaid are counted and shown but do not reduce it.
    const [r] = buildClose(
      [person({ ...monThu, shiftsWorked: 14, shiftsHoliday: 2 })], PERIOD.from, PERIOD.to,
    );
    expect(r.shiftsDue).toBe(14);
    expect(r.shiftBalance).toBe(0);
  });

  it("shows shifts over the rota as a positive balance", () => {
    const [r] = buildClose([person({ ...monThu, shiftsWorked: 19 })], PERIOD.from, PERIOD.to);
    expect(r.shiftBalance).toBe(3);
  });

  it("never asks for negative work when a rota changed mid-period", () => {
    // More holiday than shifts due is a rota change, not a debt.
    const [r] = buildClose(
      [person({ ...monThu, shiftsWorked: 0, shiftsHoliday: 20 })], PERIOD.from, PERIOD.to,
    );
    expect(r.shiftsDue).toBe(0);
    expect(r.shiftBalance).toBe(0);
  });

  it("says nothing about somebody with no rota on file", () => {
    const [r] = buildClose([person({ shiftsWorked: 9 })], PERIOD.from, PERIOD.to);
    expect(r.shiftsDue).toBeNull();
    expect(r.shiftBalance).toBeNull();
  });

  it("keeps a board nobody planned out of the deficit", () => {
    // The night board went twenty-seven of this period's twenty-eight days unplanned.
    // Counted with everybody else that is forty-eight invented deficits burying the two
    // or three that are real.
    const t = closeTotals(buildClose([
      person({ employeeId: "a", ...monThu, shiftsWorked: 0, plannedDates: new Set() }),
      person({ employeeId: "b", ...monThu, shiftsWorked: 14, plannedDates: null }),
    ], PERIOD.from, PERIOD.to));
    expect(t.deficitShifts).toBe(2);
    // Counted, because a clean zero for somebody the board never covered is not the
    // same as somebody who worked their rota, and the close has to say which.
    expect(t.onUnplannedBoard).toBe(1);
  });

  it("does not let one planned day make a whole period count", () => {
    // The bug this replaced: `boardPlanned` was a boolean, and the thirty names on the
    // Night board on 07/08 flipped all forty-eight of that crew from excluded to a full
    // period short.
    const oneDay = new Set(["2026-08-07"]);
    const [r] = buildClose(
      [person({ ...monThu, shiftsWorked: 0, plannedDates: oneDay })], PERIOD.from, PERIOD.to,
    );
    // 07/08 is a Friday and Mon–Thu does not cover it, so nothing is due at all.
    expect(r.shiftsDue).toBe(0);
    expect(r.shiftBalance).toBe(0);
  });

  it("charges only the rostered days the board was actually filled in for", () => {
    // Mon–Thu over the period is sixteen shifts. If the board was planned on only four
    // of those days, four is what can be measured — the other twelve are a gap in the
    // record, not twelve absences.
    const four = new Set(["2026-07-13", "2026-07-14", "2026-07-15", "2026-07-16"]);
    const [r] = buildClose(
      [person({ ...monThu, shiftsWorked: 3, plannedDates: four })], PERIOD.from, PERIOD.to,
    );
    expect(r.shiftsDue).toBe(4);
    expect(r.shiftBalance).toBe(-1);
  });

  it("never adds shifts to hours", () => {
    // Somebody who works every shift and goes home at two is LEVEL on shifts and SHORT
    // on hours. The two answer different questions and the row must say both.
    const [r] = buildClose([person({
      ...monThu, shiftsWorked: 16, clockedBalanceMin: -9 * 60, partDayHours: 9,
    })], PERIOD.from, PERIOD.to);
    expect(r.shiftBalance).toBe(0);
    expect(r.closingHours).toBe(-9);
    expect(r.owedHours).toBe(9);
  });

  it("exports the shift columns beside the hours", () => {
    const [row] = closeToCsvRows(buildClose(
      [person({ ...monThu, shiftsWorked: 18 })], PERIOD.from, PERIOD.to,
    ));
    const at = (h: string) => row[CLOSE_HEADERS.indexOf(h)];
    expect(at("Rota")).toBe("Mon–Thu days");
    expect(at("Shifts due")).toBe(16);
    expect(at("Shifts worked")).toBe(18);
    expect(at("Shifts +/−")).toBe(2);
  });
});

/**
 * The crews the close groups by.
 *
 * The page read `boardShiftFor`, which folds five crews onto the two wall charts the
 * factory actually plans — so Weekend, Warehouse Day and Warehouse Weekend all arrived
 * here labelled "Day". Fifty-eight people sat in a subtotal of seventy-seven, and the
 * filter had no way to ask for any of them.
 *
 * The board fold is right for the board and wrong for the close: a pay period is not a
 * wall chart, and the crew is what says which days somebody was due in.
 */
describe("closeCrews", () => {
  const crewed = (shift: string | null, id: string) => person({ shift, employeeId: id, name: id });
  const build = (...c: (string | null)[]) =>
    buildClose(c.map((s, i) => crewed(s, `e${i}`)), PERIOD.from, PERIOD.to);

  it("keeps the weekend crew out of Day", () => {
    expect(closeCrews(build("Day", "Weekend", "Night"))).toEqual(["Day", "Night", "Weekend"]);
  });

  it("names the warehouse crews rather than folding them into days", () => {
    expect(closeCrews(build("Warehouse Day", "Warehouse Weekend")))
      .toEqual(["Warehouse Day", "Warehouse Weekend"]);
  });

  it("offers only the crews the period actually holds", () => {
    expect(closeCrews(build("Day", "Day", "Night"))).toEqual(["Day", "Night"]);
  });

  it("offers a place for somebody whose crew was never recorded, so they cannot hide", () => {
    // One row on file has a null shift_group. Under a crew filter with no bucket for
    // them they would vanish from every view except "all" — a person dropping out of a
    // document somebody is paid from.
    expect(closeCrews(build("Day", null))).toEqual(["Day", NO_CREW]);
    expect(filterByCrew(build("Day", null), NO_CREW)).toHaveLength(1);
  });

  it("splits the subtotals with nobody counted twice", () => {
    const rows = build("Day", "Weekend", "Weekend", "Night");
    const perCrew = closeCrews(rows).map((c) => filterByCrew(rows, c).length);
    expect(perCrew).toEqual([1, 1, 2]);
    expect(perCrew.reduce((a, b) => a + b, 0)).toBe(rows.length);
  });
});

/**
 * The department, asked for alongside the crew.
 *
 * "Production weekend" is not a crew and never was. The Weekend crew is forty people
 * and thirty-one of them are on the lines; the other nine are Hygiene, Lab and Office,
 * who work the same days and are not what somebody asking for weekend production
 * means. Crew alone could not separate them, so the close offered a subtotal of forty
 * to a question about thirty-one.
 *
 * Two filters that compose, rather than a "Production Weekend" entry welded into the
 * crew list: the same select also answers Production Night, Hygiene Weekend and the
 * eleven other pairs, none of which would have existed as hardcoded options.
 */
describe("closeDepartments", () => {
  const at = (department: string | null, shift: string | null, id: string) =>
    person({ department, shift, employeeId: id, name: id });
  const build = (...p: [string | null, string | null][]) =>
    buildClose(p.map(([d, s], i) => at(d, s, `e${i}`)), PERIOD.from, PERIOD.to);

  it("offers only the departments the period actually holds, alphabetically", () => {
    const rows = build(["Production", "Day"], ["Hygiene", "Weekend"], ["Production", "Night"]);
    expect(closeDepartments(rows)).toEqual(["Hygiene", "Production"]);
  });

  it("narrows to production weekend without touching the other weekend departments", () => {
    const rows = build(
      ["Production", "Weekend"], ["Production", "Weekend"],
      ["Hygiene", "Weekend"], ["Production", "Day"],
    );
    expect(filterClose(rows, { crew: "Weekend", department: "Production" })).toHaveLength(2);
  });

  it("leaves the rows alone when neither filter is set", () => {
    const rows = build(["Production", "Day"], ["Office", "Night"]);
    expect(filterClose(rows, { crew: "all", department: "all" })).toEqual(rows);
  });

  it("takes either filter on its own", () => {
    const rows = build(["Production", "Day"], ["Production", "Weekend"], ["Office", "Weekend"]);
    expect(filterClose(rows, { crew: "all", department: "Production" })).toHaveLength(2);
    expect(filterClose(rows, { crew: "Weekend", department: "all" })).toHaveLength(2);
  });

  it("keeps a blank department out of the named ones rather than inventing a department", () => {
    // Eight active records carry an empty string, not a null. Trimmed to the same
    // bucket, because a filter entry labelled "" is unclickable and unreadable.
    const rows = build(["Production", "Day"], [null, "Night"], ["   ", "Night"]);
    expect(closeDepartments(rows)).toEqual(["Production", NO_DEPARTMENT]);
    expect(filterClose(rows, { crew: "all", department: NO_DEPARTMENT })).toHaveLength(2);
    expect(departmentLabel(NO_DEPARTMENT)).toBe("No department recorded");
  });

  it("takes several departments at once, with the crew still applied", () => {
    const rows = build(
      ["Hygiene", "Weekend"], ["Lab", "Weekend"], ["Lab", "Day"],
      ["Production", "Weekend"], [null, "Weekend"],
    );
    expect(filterClose(rows, { crew: "all", department: ["Hygiene", "Lab"] })).toHaveLength(3);
    expect(filterClose(rows, { crew: "Weekend", department: ["Hygiene", "Lab"] })).toHaveLength(2);
    expect(filterClose(rows, { crew: "all", department: ["Lab", NO_DEPARTMENT] })).toHaveLength(3);
  });

  it("reads nothing ticked as every department, not as nobody", () => {
    const rows = build(["Production", "Day"], ["Office", "Night"]);
    expect(filterClose(rows, { crew: "all", department: [] })).toEqual(rows);
  });

  it("splits the subtotals with nobody counted twice", () => {
    const rows = build(["Production", "Day"], ["Production", "Night"], ["Lab", "Day"], [null, "Day"]);
    const per = closeDepartments(rows)
      .map((d) => filterClose(rows, { crew: "all", department: d }).length);
    expect(per.reduce((a, b) => a + b, 0)).toBe(rows.length);
  });
});

describe("countDaysAway", () => {
  // The clocks and the hand-marked board both record the same day, and the close read
  // both and added them. Across the records on file that is 1072 days counted twice as
  // present and 145 counted twice as an absence, over eighty-two people — on the
  // document somebody is paid from.
  const clock = (on_date: string, o: { worked_minutes?: number; absence_name?: string } = {}) =>
    ({ employee_id: "e1", on_date, worked_minutes: o.worked_minutes ?? 0, absence_name: o.absence_name ?? null });
  const mark = (on_date: string, status: string) => ({ employee_id: "e1", on_date, status });

  it("counts a day the clocks recorded", () => {
    const c = countDaysAway([clock("2026-09-08", { worked_minutes: 660 })], [])!.get("e1")!;
    expect(c.daysPresent).toBe(1);
  });

  it("counts a day only the hand-marked board recorded", () => {
    // `attendance_days` is empty until a TimeMoto import runs, so for most of the
    // factory the marks are the only record there is.
    const c = countDaysAway([], [mark("2026-09-08", "present")])!.get("e1")!;
    expect(c.daysPresent).toBe(1);
  });

  it("counts a day both of them recorded ONCE", () => {
    const c = countDaysAway(
      [clock("2026-09-08", { worked_minutes: 660 })], [mark("2026-09-08", "present")],
    )!.get("e1")!;
    expect(c.daysPresent).toBe(1);
  });

  it("counts an absence both of them recorded once", () => {
    const c = countDaysAway(
      [clock("2026-09-08", { absence_name: "Sick" })], [mark("2026-09-08", "sick")],
    )!.get("e1")!;
    expect(c.absences).toEqual({ Sick: 1 });
    expect(c.daysPresent).toBe(0);
  });

  it("lets the clocks settle a day the two disagree about", () => {
    // Thirty-two days are marked present by hand and absent by the clocks. The clocks
    // are the measurement; the mark is somebody's recollection. One of them has to win
    // and it cannot be both, which is what adding them said.
    const c = countDaysAway(
      [clock("2026-09-08", { absence_name: "Unpaid Leave" })], [mark("2026-09-08", "present")],
    )!.get("e1")!;
    expect(c.absences).toEqual({ "Unpaid Leave": 1 });
    expect(c.daysPresent).toBe(0);
  });

  it("keeps a day the clocks recorded as neither present nor away out of both", () => {
    // Zero minutes and no absence name is a row that says nothing happened, not a day
    // somebody stood on a line.
    const c = countDaysAway([clock("2026-09-08")], [])!.get("e1")!;
    expect(c.daysPresent).toBe(0);
    expect(c.absences).toEqual({});
  });

  it("keeps people apart", () => {
    const counted = countDaysAway(
      [{ employee_id: "a", on_date: "2026-09-08", worked_minutes: 660, absence_name: null }],
      [{ employee_id: "b", on_date: "2026-09-08", status: "present" }],
    );
    expect(counted.get("a")!.daysPresent).toBe(1);
    expect(counted.get("b")!.daysPresent).toBe(1);
  });

  /** Every Friday to Monday from Mon 07/09/2026 to Sun 11/10/2026: twenty days. */
  const weekendDays = () => {
    const out: string[] = [];
    for (let d = new Date(Date.UTC(2026, 8, 7)); d <= new Date(Date.UTC(2026, 9, 11)); d.setUTCDate(d.getUTCDate() + 1)) {
      if ([5, 6, 0, 1].includes(d.getUTCDay())) out.push(d.toISOString().slice(0, 10));
    }
    return out;
  };

  it("never counts more present days than the person's days on the clock or the board", () => {
    // The shape of the 44: a Fri–Mon person the clocks recorded on all twenty rota
    // days, marked present on the board for the same twenty and four more.
    const rota = weekendDays();
    expect(rota).toHaveLength(20);
    const extra = ["2026-09-08", "2026-09-15", "2026-09-22", "2026-09-29"];
    const c = countDaysAway(
      rota.map((d) => clock(d, { worked_minutes: 660 })),
      [...rota, ...extra].map((d) => mark(d, "present")),
    ).get("e1")!;
    expect(c.daysPresent).toBe(24);
  });

  it("refuses a mark with no date instead of counting it on top of the clocks", () => {
    // What the page did while it selected `employee_id, status` and left the date out.
    const rota = weekendDays();
    const c = countDaysAway(
      rota.map((d) => clock(d, { worked_minutes: 660 })),
      rota.map(() => ({ employee_id: "e1", status: "present" }) as never),
    ).get("e1")!;
    expect(c.daysPresent).toBe(20);
  });

  it("counts two clock rows for the same day as one day", () => {
    const c = countDaysAway(
      [clock("2026-09-11", { worked_minutes: 300 }), clock("2026-09-11", { worked_minutes: 360 })],
      [],
    ).get("e1")!;
    expect(c.daysPresent).toBe(1);
  });

  it("lets an absence on either clock row for the day decide it, once", () => {
    const c = countDaysAway(
      [clock("2026-09-11", { worked_minutes: 0 }), clock("2026-09-11", { absence_name: "Sick" })],
      [],
    ).get("e1")!;
    expect(c).toEqual({ daysPresent: 0, absences: { Sick: 1 } });
  });

  it("counts a day marked twice on the board once", () => {
    const c = countDaysAway([], [mark("2026-09-12", "present"), mark("2026-09-12", "present")]).get("e1")!;
    expect(c.daysPresent).toBe(1);
  });
});

describe("payrollEmpty — a coluna por preencher não é uma coluna de zeros", () => {
  // `overtime_entries` tem 0 linhas nos 29 períodos: nunca foi lançado overtime de
  // folha, em período nenhum. Por isso esta não é uma condição rara — é a condição
  // permanente até alguém começar a lançar, e o ecrã tem de a saber dizer.
  const closeOf = (...people: ClosePersonInput[]) =>
    closeTotals(buildClose(people, PERIOD.from, PERIOD.to));

  it("é verdade quando ninguém tem figura de folha", () => {
    expect(closeOf(person({ payrollOtHours: null }), person({ employeeId: "e2", payrollOtHours: null })).payrollEmpty)
      .toBe(true);
  });

  it("é falsa assim que alguém tem, mesmo que o valor seja zero", () => {
    // Zero lançado é uma afirmação do escritório; nada lançado é a ausência dela.
    expect(closeOf(person({ payrollOtHours: 0 })).payrollEmpty).toBe(false);
    expect(closeOf(person({ payrollOtHours: null }), person({ employeeId: "e2", payrollOtHours: 0 })).payrollEmpty)
      .toBe(false);
  });

  it("é falsa num fecho sem gente, que não é a mesma coisa que uma coluna vazia", () => {
    // Sem linhas não há afirmação nenhuma a fazer sobre a folha.
    expect(closeTotals([]).payrollEmpty).toBe(false);
  });

  it("a soma de zero e o nada ficam distinguíveis", () => {
    // O perigo concreto: `payrollOtHours` soma 0.00 nos dois casos. Só o
    // `payrollEmpty` separa "o escritório lançou zero" de "o escritório não lançou".
    const vazio = closeOf(person({ payrollOtHours: null }));
    const lancado = closeOf(person({ payrollOtHours: 0 }));
    expect(vazio.payrollOtHours).toBe(lancado.payrollOtHours);
    expect(vazio.payrollEmpty).not.toBe(lancado.payrollEmpty);
  });
});

describe("pickClosePeriod — abrir no periodo errado e pior do que abrir vazio", () => {
  // Ordenados por start_date DESCENDENTE, como o hook os devolve.
  const PERIODOS = [
    { id: "p2028", name: "January 2028", start_date: "2028-01-10", end_date: "2028-02-06" },
    { id: "pSet", name: "September 2026", start_date: "2026-09-07", end_date: "2026-10-11" },
    { id: "pMar", name: "March 2026", start_date: "2026-02-09", end_date: "2026-03-08" },
  ];

  it("abre no periodo que cobre o dia", () => {
    const r = pickClosePeriod(PERIODOS, "2026-10-03");
    expect(r.period?.id).toBe("pSet");
    expect(r.isFallback).toBe(false);
  });

  it("num dia sem periodo, NAO salta para o mais futuro", () => {
    // 12/01 a 08/02/2026 e um dos dois buracos reais. A versao antiga devolvia aqui
    // `periods[0]` — January 2028 — e o ecra abria dois anos a frente sem o dizer.
    const r = pickClosePeriod(PERIODOS, "2026-01-20");
    expect(r.period?.id).not.toBe("p2028");
    expect(r.period).toBeNull(); // nenhum comecou ainda nesta amostra
  });

  it("recua para o ultimo periodo ja comecado, e assume que recuou", () => {
    // 09/03 a 06/09/2026: depois do March 2026 e antes do September 2026.
    const r = pickClosePeriod(PERIODOS, "2026-05-01");
    expect(r.period?.id).toBe("pMar");
    expect(r.isFallback).toBe(true);
  });

  it("uma escolha explicita manda, e nunca e um recuo", () => {
    const r = pickClosePeriod(PERIODOS, "2026-10-03", "p2028");
    expect(r.period?.id).toBe("p2028");
    expect(r.isFallback).toBe(false);
  });

  it("um id que ja nao existe nao cai em periodo nenhum por engano", () => {
    const r = pickClosePeriod(PERIODOS, "2026-10-03", "apagado");
    expect(r.period).toBeNull();
    expect(r.isFallback).toBe(false);
  });
});

describe("summaryCrewRows", () => {
  const byCrew = [{ shift: "Day" }, { shift: "Night" }, { shift: "Weekend" }];

  it("lists every crew when the sheet is about every crew", () => {
    expect(summaryCrewRows(byCrew, "all").map((c) => c.shift)).toEqual(["Day", "Night", "Weekend"]);
  });

  it("lists no other crew once one is chosen — the total row is that crew", () => {
    // Production · Weekend printed Day and Night above its own total.
    expect(summaryCrewRows(byCrew, "Weekend")).toEqual([]);
  });

  it("does not repeat a lone crew as a row and again as the total", () => {
    expect(summaryCrewRows([{ shift: "Day" }], "all")).toEqual([]);
  });
});

/**
 * Finding one person.
 *
 * The rows are keyed on the record's id from the query to the paper, so a search for
 * a name two people share returns two rows — never one row carrying both of them.
 */
describe("searchClose", () => {
  const rows = buildClose([
    person({ employeeId: "a1", name: "Ana Silva", employeeRef: "1001", clockedBalanceMin: 120 }),
    person({ employeeId: "a2", name: "Ana Silva", employeeRef: "1002", clockedBalanceMin: -60 }),
    person({ employeeId: "j1", name: "João Gonçalves", employeeRef: "2040" }),
    person({ employeeId: "e9f3c2aa-0000-4000-8000-000000000001", name: "Bruno Costa", employeeRef: null }),
  ], PERIOD.from, PERIOD.to);

  it("finds by name, in any order and without the accents", () => {
    expect(searchClose(rows, "joao").map((r) => r.employeeId)).toEqual(["j1"]);
    expect(searchClose(rows, "  GONÇALVES   joão ").map((r) => r.employeeId)).toEqual(["j1"]);
  });

  it("keeps two people with one name apart, each with their own figures", () => {
    const found = searchClose(rows, "ana silva");
    expect(found.map((r) => r.employeeId).sort()).toEqual(["a1", "a2"]);
    expect(found.find((r) => r.employeeId === "a1")!.overtimeHours).toBe(2);
    expect(found.find((r) => r.employeeId === "a2")!.owedHours).toBe(1);
  });

  it("finds by badge number, which tells the two apart", () => {
    expect(searchClose(rows, "1002").map((r) => r.employeeId)).toEqual(["a2"]);
  });

  it("finds by the record's own id", () => {
    expect(searchClose(rows, "e9f3c2aa").map((r) => r.name)).toEqual(["Bruno Costa"]);
  });

  // The id is hex: "42", "ab", "dee" sit inside most of them. Matched as a substring,
  // a two-digit badge search returned 43 of 200 people, and the totals and the printed
  // sheet came with them.
  it("does not find somebody because a few typed characters happen to sit inside their id", () => {
    const hex = buildClose([
      person({ employeeId: "7f42ab1c-dee0-4000-8000-000000000042", name: "Carla Dias", employeeRef: "3001" }),
      person({ employeeId: "11111111-0000-4000-8000-000000000001", name: "Rui Lopes", employeeRef: "1042" }),
    ], PERIOD.from, PERIOD.to);
    expect(searchClose(hex, "42").map((r) => r.name)).toEqual(["Rui Lopes"]);
    expect(searchClose(hex, "ab")).toEqual([]);
    expect(searchClose(hex, "dee")).toEqual([]);
    expect(searchClose(hex, "7f42ab1c").map((r) => r.name)).toEqual(["Carla Dias"]);
  });

  it("returns everybody for an empty search, and nobody for a name not on file", () => {
    expect(searchClose(rows, "   ")).toBe(rows);
    expect(searchClose(rows, "zé ninguém")).toEqual([]);
  });

  it("narrows what the filters already narrowed, and changes no figure", () => {
    const night = buildClose([
      person({ employeeId: "a1", name: "Ana Silva", shift: "Day", clockedBalanceMin: 120 }),
      person({ employeeId: "a2", name: "Ana Silva", shift: "Night", clockedBalanceMin: 300 }),
    ], PERIOD.from, PERIOD.to);
    const found = searchClose(filterClose(night, { crew: "Night", department: "all" }), "ana");
    expect(found.map((r) => r.employeeId)).toEqual(["a2"]);
    expect(closeTotals(found).overtimeHours).toBe(5);
  });
});

describe("the line filter and the lines on offer", () => {
  const AREAS = [
    { id: "l1", name: "Line 1", active: true, sort_order: 1 },
    { id: "l2", name: "Line 2", active: true, sort_order: 2 },
    { id: "hy", name: "Hygiene", active: true, sort_order: 10 },
    { id: "pill", name: "Pill Line", active: false, sort_order: 5 },
    { id: "old", name: "Old Line", active: false, sort_order: 6 },
  ];
  const rows = buildClose([
    person({ employeeId: "p1", lineId: "l1" }),
    person({ employeeId: "p2", lineId: "l1" }),
    person({ employeeId: "p3", lineId: "pill" }),
    person({ employeeId: "p4", lineId: "hy", department: "Hygiene" }),
    person({ employeeId: "p5", lineId: null }),
    person({ employeeId: "p6", lineId: "deleted-area" }),
  ], PERIOD.from, PERIOD.to);

  it("offers every line on the board, in the board's order, with its head count", () => {
    expect(closeLineOptions(rows, AREAS).map((o) => [o.label, o.people])).toEqual([
      ["Line 1", 2], ["Line 2", 0], ["Pill Line", 1], ["Hygiene", 1],
      ["Line no longer on file", 1], ["No line recorded", 1],
    ]);
  });

  it("keeps an empty line on offer, and a switched-off one only while somebody is on it", () => {
    const opts = closeLineOptions(rows, AREAS);
    expect(opts.find((o) => o.id === "l2")?.people).toBe(0);
    expect(opts.find((o) => o.id === "pill")?.inactive).toBe(true);
    expect(opts.some((o) => o.id === "old")).toBe(false);
  });

  it("filters by line id, the unplaced bucket included, alongside department and crew", () => {
    const ids = (line: string[], department: string[] = []) =>
      filterClose(rows, { crew: "all", department, line }).map((r) => r.employeeId);
    expect(ids(["l1"])).toEqual(["p1", "p2"]);
    expect(ids([NO_LINE])).toEqual(["p5"]);
    expect(ids(["l1", "hy"], ["Hygiene"])).toEqual(["p4"]);
    expect(ids(["l2"])).toEqual([]);
    expect(ids([])).toHaveLength(6);
  });

  it("carries the badge number, line and period comment to the CSV after the columns it always had", () => {
    const [row] = closeToCsvRows(buildClose(
      [person({ employeeRef: "1001", lineName: "Line 1", comment: "Checked with payroll" })], PERIOD.from, PERIOD.to,
    ));
    expect(CLOSE_HEADERS.slice(-8)).toEqual(["Employee no.", "Line", "Comments", "Left on", "Started on", "Sick (h)", "Unpaid (h)", "Negative (h)"]);
    expect(row.slice(-8)).toEqual(["1001", "Line 1", "Checked with payroll", "", "", 0, 0, 0]);
    expect(CLOSE_HEADERS[0]).toBe("Employee");
    expect(CLOSE_HEADERS[19]).toBe("Part day (h)");
  });
});
