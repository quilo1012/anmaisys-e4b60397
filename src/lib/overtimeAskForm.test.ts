import { describe, expect, it } from "vitest";
import { MAX_OVERTIME_HEADCOUNT, headcountHint, parseHeadcount, plannedHoursCeiling } from "@/lib/overtimeAskForm";

describe("parseHeadcount", () => {
  it("vazio é sem limite", () => {
    expect(parseHeadcount("")).toEqual({ value: null, error: null });
    expect(parseHeadcount("   ")).toEqual({ value: null, error: null });
  });
  it("aceita de 1 até ao teto", () => {
    expect(parseHeadcount("1").value).toBe(1);
    expect(parseHeadcount(` ${MAX_OVERTIME_HEADCOUNT} `).value).toBe(MAX_OVERTIME_HEADCOUNT);
  });
  it.each(["-5", "0", "2.5", "abc", "1e3", "51", "99999"])("recusa %s", (raw) => {
    const r = parseHeadcount(raw);
    expect(r.value).toBeNull();
    expect(r.error).toBeTruthy();
  });
});

describe("headcountHint", () => {
  it("nunca repete um número inválido", () => {
    expect(headcountHint("-5")).not.toContain("-5");
    expect(headcountHint("99999")).not.toContain("99999");
  });
  it("fala do número quando é válido, no singular e no plural", () => {
    expect(headcountHint("1")).toBe("The first 1 to say yes is booked; anyone after goes on the reserve list.");
    expect(headcountHint("4")).toContain("The first 4 to say yes are booked");
  });
});

describe("plannedHoursCeiling", () => {
  it("pedidos × pessoas × janela", () => {
    expect(plannedHoursCeiling(2, 4, "06:00", "18:00")).toBe(96);
    expect(plannedHoursCeiling(1, 3, "18:00", "02:00")).toBe(24); // atravessa a meia-noite
  });
  it("sem número de pessoas não há teto", () => {
    expect(plannedHoursCeiling(3, null, "06:00", "18:00")).toBeNull();
  });
});

import { addDays, monthWeeks, planAskDates, quickDates } from "@/lib/overtimeAskForm";
import { duplicateOf } from "@/lib/overtimeCalendar";
import { bankHoliday } from "@/lib/ukBankHolidays";

describe("quickDates", () => {
  // Sunday 20/12/2026
  it("tomorrow", () => expect(quickDates("tomorrow", "2026-12-20")).toEqual(["2026-12-21"]));
  it("the coming weekend", () => {
    expect(quickDates("weekend", "2026-12-21")).toEqual(["2026-12-26", "2026-12-27"]); // from a Monday
    expect(quickDates("weekend", "2026-12-26")).toEqual(["2026-12-27"]);              // from a Saturday: Sunday only
  });
  it("the next five working days, skipping the weekend", () => {
    expect(quickDates("workweek", "2026-12-24")).toEqual(["2026-12-25", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]);
  });
});

describe("monthWeeks", () => {
  it("starts on Monday and pads the edges", () => {
    const w = monthWeeks(2026, 11); // December 2026 starts on a Tuesday
    expect(w[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(w.flat().filter(Boolean)).toHaveLength(31);
    expect(w.every((r) => r.length === 7)).toBe(true);
  });
});

describe("planAskDates", () => {
  const now = new Date(2026, 11, 22, 9, 5); // Tue 22/12 09:05
  const existing = [
    { id: "a", on_date: "2026-12-23", starts_at: "06:00:00", ends_at: "18:00:00", department: null, status: "open" },
    { id: "b", on_date: "2026-12-24", starts_at: "06:00:00", ends_at: "18:00:00", department: null, status: "cancelled" },
  ];
  const base = { startsAt: "06:00", endsAt: "18:00", department: null, existing, now, duplicateOf };

  it("publishes new dates, skips duplicates, and a cancelled ask does not block", () => {
    const rows = planAskDates({ ...base, dates: ["2026-12-24", "2026-12-23", "2026-12-23"] });
    expect(rows.map((r) => [r.date, r.action, r.reason])).toEqual([
      ["2026-12-23", "skip", "duplicate"], ["2026-12-24", "publish", null],
    ]);
  });
  it("skips a window that has already begun today, but not tonight's", () => {
    expect(planAskDates({ ...base, dates: ["2026-12-22"] })[0].reason).toBe("started");
    expect(planAskDates({ ...base, startsAt: "18:00", endsAt: "06:00", dates: ["2026-12-22"] })[0].action).toBe("publish");
  });
  it("names bank holidays", () => {
    expect(planAskDates({ ...base, dates: ["2026-12-25"] })[0].holiday).toBe("Christmas Day");
    expect(bankHoliday("2026-12-28")).toMatch(/Boxing Day/);
    expect(bankHoliday(addDays("2026-12-28", 1))).toBeNull();
  });
});

import { ALERT_TITLE, alertBody } from "@/lib/overtimeAskForm";

describe("alertBody — what the phone shows", () => {
  it("matches the database's own text (production row: 'Sun 10/01 · Day · 06:00–18:00')", () => {
    expect(ALERT_TITLE).toBe("New overtime available");
    expect(alertBody({ date: "2027-01-10", startsAt: "06:00", endsAt: "18:00", department: null, headcount: null }))
      .toBe("Sun 10/01 · Day · 06:00–18:00");
  });
  it("adds the department and the number, never the note", () => {
    expect(alertBody({ date: "2026-12-29", startsAt: "18:00", endsAt: "06:00", department: "Packing", headcount: 4 }))
      .toBe("Tue 29/12 · Night · 18:00–06:00 · Packing · need 4");
  });
  it("calls a 05:00 start Night and a 17:00 start Day, as the trigger does", () => {
    expect(alertBody({ date: "2026-12-29", startsAt: "05:00", endsAt: "13:00", department: null, headcount: null })).toContain("· Night ·");
    expect(alertBody({ date: "2026-12-29", startsAt: "17:00", endsAt: "01:00", department: null, headcount: null })).toContain("· Day ·");
  });
});

import { firstFreeDay, startDays } from "@/lib/overtimeAskForm";

describe("firstFreeDay — where the dialog opens", () => {
  const now = new Date(2026, 11, 22, 9, 0);
  const ask = (on_date: string, over: Record<string, unknown> = {}) =>
    ({ id: on_date, on_date, starts_at: "06:00:00", ends_at: "18:00:00", department: null, status: "open", ...over });
  const base = { from: "2026-12-23", startsAt: "06:00", endsAt: "18:00", department: null, now, duplicateOf };

  it("is the first day itself when nothing is asked", () => {
    expect(firstFreeDay({ ...base, existing: [] })).toBe("2026-12-23");
  });
  it("skips the days that already have this shift", () => {
    expect(firstFreeDay({ ...base, existing: [ask("2026-12-23"), ask("2026-12-24")] })).toBe("2026-12-25");
  });
  it("another shift or a cancelled ask does not take the day", () => {
    expect(firstFreeDay({ ...base, existing: [ask("2026-12-23", { starts_at: "18:00:00", ends_at: "06:00:00" })] })).toBe("2026-12-23");
    expect(firstFreeDay({ ...base, existing: [ask("2026-12-23", { status: "cancelled" })] })).toBe("2026-12-23");
  });
  it("is null when every day it looks at is taken", () => {
    expect(firstFreeDay({ ...base, existing: startDays("2026-12-23").map((d) => ask(d)) })).toBeNull();
  });
  it("looks two weeks ahead, across the year end", () => {
    expect(startDays("2026-12-23")).toHaveLength(14);
    expect(startDays("2026-12-23").at(-1)).toBe("2027-01-05");
  });
});
