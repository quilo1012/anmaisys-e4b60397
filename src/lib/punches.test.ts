import { describe, it, expect } from "vitest";
import { allowedPunches, kioskPunches, autoPunch, breaksStationPass, fobNorm, personNow, stationOf, whoIsInNow, type Punch } from "./punches";

const at = (hm: string) => `2026-12-18T${hm}:00Z`;
const A75 = { allowanceMin: 75 };
const p = (id: string, emp: string, kind: string, hm: string): Punch => ({ id, employee_id: emp, kind, punched_at: at(hm) });

describe("personNow", () => {
  it("is nobody before the first clock-in and after a clock-out", () => {
    expect(personNow([], new Date(at("10:00")), A75)).toBeNull();
    expect(personNow([p("1", "a", "clock_in", "06:00"), p("2", "a", "clock_out", "14:00")], new Date(at("15:00")), A75)).toBeNull();
  });

  it("counts the break in progress against the shift's whole allowance", () => {
    const list = [p("1", "a", "clock_in", "06:00"), p("2", "a", "break_start", "10:00")];
    expect(personNow(list, new Date(at("11:15")), A75)).toMatchObject({ state: "break", breakMin: 75, remainingMin: 0, overLimit: false });
    // One break earns 5 min of tolerance: red only past 80 (owner's rule, 19/12/2026).
    expect(personNow(list, new Date(at("11:16")), A75)).toMatchObject({ remainingMin: -1, overLimit: false });
    expect(personNow(list, new Date(at("11:21")), A75)).toMatchObject({ remainingMin: -6, overLimit: true });
  });

  it("adds every break of the shift: 1h on an 8-hour rota is spent by 30 + 31 minutes", () => {
    const list = [
      p("1", "a", "break_start", "10:00"), p("2", "a", "break_end", "10:30"),
      p("3", "a", "break_start", "13:00"),
    ];
    // Two breaks earn 10 min of tolerance: 61 of 60 is not over yet (owner's rule, 19/12/2026).
    expect(personNow(list, new Date(at("13:31")), { allowanceMin: 60 })).toMatchObject({ breakTotalMin: 61, breaks: 2, remainingMin: -1, overLimit: false });
    expect(personNow(list, new Date(at("13:41")), { allowanceMin: 60 })).toMatchObject({ breakTotalMin: 71, remainingMin: -11, overLimit: true });
  });

  it("does not count a break from before this shift's start", () => {
    const list = [p("1", "a", "break_start", "05:00"), p("2", "a", "break_end", "05:40"), p("3", "a", "break_start", "08:00")];
    expect(personNow(list, new Date(at("08:10")), { allowanceMin: 75, shiftStart: at("06:00") })).toMatchObject({ breakTotalMin: 10, breaks: 1 });
  });

  it("adds finished breaks to the shift's total and reads back as in", () => {
    const list = [
      p("1", "a", "clock_in", "06:00"), p("2", "a", "break_start", "08:00"), p("3", "a", "break_end", "08:15"),
      p("4", "a", "break_start", "12:00"), p("5", "a", "break_end", "12:30"),
    ];
    expect(personNow(list, new Date(at("13:00")), A75)).toMatchObject({ state: "in", breakMin: 0, breakTotalMin: 45, breaks: 2 });
  });

  it("treats a clock-in older than 16 hours as a forgotten clock-out", () => {
    expect(personNow([p("1", "a", "clock_in", "06:00")], new Date(at("22:01")), A75)).toBeNull();
  });

  it("only counts breaks since the latest clock-in", () => {
    const list = [
      p("1", "a", "clock_in", "00:10"), p("2", "a", "break_start", "01:00"), p("3", "a", "break_end", "02:00"),
      p("4", "a", "clock_out", "05:00"), p("5", "a", "clock_in", "06:00"),
    ];
    expect(personNow(list, new Date(at("07:00")), A75)).toMatchObject({ state: "in", breakTotalMin: 0, breaks: 0 });
  });
});

describe("a break without a kiosk clock-in (TimeMoto clocks the shift)", () => {
  it("is on a break from the reception, and gone from the list once it ends", () => {
    const list = [p("1", "a", "break_start", "10:00")];
    expect(personNow(list, new Date(at("10:20")), A75)).toMatchObject({ state: "break", breakMin: 20, clockedInAt: null });
    expect(personNow([...list, p("2", "a", "break_end", "10:25")], new Date(at("10:30")), A75)).toBeNull();
  });
  it("forgets a break nobody ended after 16 hours", () => {
    expect(personNow([p("1", "a", "break_start", "01:00")], new Date(at("17:01")), A75)).toBeNull();
  });
});

describe("stations", () => {
  it("reads the station from the address, and anything else is the full kiosk", () => {
    expect(stationOf("break_start")).toBe("break_start");
    expect(stationOf("break_end")).toBe("break_end");
    expect(stationOf("x")).toBe("full");
    expect(stationOf(null)).toBe("full");
  });
});

describe("whoIsInNow", () => {
  it("puts whoever is over the limit first", () => {
    const list = [
      p("1", "a", "clock_in", "06:00"),
      p("2", "b", "clock_in", "06:00"), p("3", "b", "break_start", "09:00"),
      p("4", "c", "clock_in", "06:00"), p("5", "c", "break_start", "09:50"),
    ];
    expect(whoIsInNow(list, new Date(at("10:20")), () => ({ allowanceMin: 60 })).map((x) => x.employee_id)).toEqual(["b", "c", "a"]);
  });
});

describe("the kiosk's buttons and the FOB number", () => {
  it("offers only the punches the database will accept", () => {
    expect(allowedPunches("off")).toEqual(["clock_in", "break_start"]);
    expect(allowedPunches("in")).toEqual(["break_start", "clock_out"]);
    expect(allowedPunches("break")).toEqual(["break_end", "clock_out"]);
  });

  it("reads a padded reader number as the printed one", () => {
    expect(fobNorm("0002905548547")).toBe("2905548547");
    expect(fobNorm(" 2905 548547 ")).toBe("2905548547");
    expect(fobNorm("ab12")).toBe("AB12");
  });
});

describe("the one production kiosk: a pass starts or ends the break (19/12/2026)", () => {
  const now = new Date("2026-12-19T15:00:00Z");
  it("someone working, or not clocked in, starts a break", () => {
    expect(autoPunch("in", "2026-12-19T06:00:00Z", now)).toBe("break_start");
    expect(autoPunch("off", null, now)).toBe("break_start");
  });
  it("someone on a break ends it", () => {
    expect(autoPunch("break", "2026-12-19T14:30:00Z", now)).toBe("break_end");
  });
  it("a second pass within 2 minutes of the start does not end it", () => {
    expect(autoPunch("break", "2026-12-19T14:58:30Z", now)).toBe("too_soon");
    expect(autoPunch("break", "2026-12-19T14:58:00Z", now)).toBe("break_end");
  });
});

describe("clock in / clock out are off for now (BLOCO 190)", () => {
  it("the kiosk offers only break buttons while the clock is off", () => {
    expect(kioskPunches("off")).toEqual(["break_start"]);
    expect(kioskPunches("in")).toEqual(["break_start"]);
    expect(kioskPunches("break")).toEqual(["break_end"]);
  });
  it("turned on, it offers what it always did", () => {
    expect(kioskPunches("off", true)).toEqual(allowedPunches("off"));
    expect(kioskPunches("break", true)).toEqual(allowedPunches("break"));
  });
});

describe("breaksStationPass: the TimeMoto backup (owner, 21/12/2026)", () => {
  const now = new Date("2026-12-21T15:00:00Z");
  it("off: exactly autoPunch", () => {
    expect(breaksStationPass("off", null, now, false)).toBe("break_start");
    expect(breaksStationPass("in", "2026-12-21T06:00:00Z", now, false)).toBe("break_start");
    expect(breaksStationPass("break", "2026-12-21T14:30:00Z", now, false)).toBe("break_end");
    expect(breaksStationPass("break", "2026-12-21T14:59:00Z", now, false)).toBe("too_soon");
  });
  it("on: asks anyone not on a break; a break still ends with one pass", () => {
    expect(breaksStationPass("off", null, now, true)).toBe("ask");
    expect(breaksStationPass("in", "2026-12-21T06:00:00Z", now, true)).toBe("ask");
    expect(breaksStationPass("break", "2026-12-21T14:30:00Z", now, true)).toBe("break_end");
    expect(breaksStationPass("break", "2026-12-21T14:59:00Z", now, true)).toBe("too_soon");
  });
  it("on: what it asks is clock in or break for someone arriving, break or clock out for someone working", () => {
    expect(kioskPunches("off", true)).toEqual(["clock_in", "break_start"]);
    expect(kioskPunches("in", true)).toEqual(["break_start", "clock_out"]);
  });
});
