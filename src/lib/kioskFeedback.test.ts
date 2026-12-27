import { describe, expect, it } from "vitest";
import { isRefusal, isRepeatPass, kioskErrorText, REPEAT_PASS_MS, savedAfterAll } from "./kioskFeedback";

describe("what a person at the kiosk reads when something fails", () => {
  it("a dropped connection says so in plain words", () => {
    for (const m of ["TypeError: Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "timeout"]) {
      expect(kioskErrorText(m)).toBe("No connection. Check the tablet's wifi and try again.");
    }
  });
  it("a signed-out tablet points at the supervisor", () => {
    expect(kioskErrorText("JWT expired")).toMatch(/not signed in/);
    expect(kioskErrorText("This login cannot use the break kiosk")).toMatch(/not signed in/);
  });
  it("the database's own refusals say what happened and what to do (audit 26/12/2026)", () => {
    expect(kioskErrorText("Already on a break")).toBe("You're already on a break. Pass your FOB again when you're back to end it.");
    expect(kioskErrorText("Not on a break")).toBe("You're not on a break, so there is no break to end.");
    expect(kioskErrorText("Already clocked in")).toBe("You're already clocked in. To go home, choose Clock out.");
    expect(kioskErrorText("Not clocked in")).toMatch(/^You're not clocked in at this kiosk\. If you clocked in on TimeMoto, clock out on TimeMoto\.$/);
    expect(kioskErrorText("On a break: end it first")).toBe("You're on a break. End it first, then clock in.");
    expect(kioskErrorText("This FOB or TimeMoto ID is not registered to anyone")).toBe("This FOB or ID isn't registered to anyone. Ask your supervisor to add it.");
    expect(kioskErrorText("Clock in and clock out are switched off for now. Breaks work as usual.")).toBe("Clock in and clock out are off at the kiosk. Use TimeMoto. Breaks work as usual.");
  });
  it("a message nobody mapped still passes through", () => {
    expect(kioskErrorText("Your break started at 10:02. Pass again after 2 minutes to end it.")).toBe("Your break started at 10:02. Pass again after 2 minutes to end it.");
  });
  it("the kiosk's own time limit reads as the server not answering", () => {
    expect(kioskErrorText("signal is aborted without reason")).toBe("The server didn't answer in time. Nothing was recorded. Try again.");
    expect(kioskErrorText("AbortError: The user aborted a request.")).toMatch(/didn't answer in time/);
  });
  it("nothing at all still says something", () => {
    expect(kioskErrorText("")).toMatch(/Try again/);
    expect(kioskErrorText(undefined)).toMatch(/Try again/);
  });
});

describe("the same FOB passed twice in a row", () => {
  it("is ignored for a few seconds after it went through", () => {
    const last = { code: "3870125", at: 1000 };
    expect(isRepeatPass("3870125", last, 1000 + REPEAT_PASS_MS - 1)).toBe(true);
    expect(isRepeatPass("3870125", last, 1000 + REPEAT_PASS_MS)).toBe(false);
  });
  it("never blocks the next person, or a first pass", () => {
    expect(isRepeatPass("2905548547", { code: "3870125", at: 1000 }, 1500)).toBe(false);
    expect(isRepeatPass("3870125", null, 1500)).toBe(false);
  });
});

describe("a login that cannot end breaks (22/12/2026)", () => {
  it("points at the tablet's login, not at the kiosk the person is already standing at", () => {
    expect(kioskErrorText("End your break at the production kiosk")).toMatch(/This tablet's login cannot end a break/);
  });
});

describe("isRefusal (audit 26/12/2026, H3)", () => {
  it("a database refusal means nothing was saved", () => {
    expect(isRefusal({ code: "P0001", message: "Already on a break" })).toBe(true);
    expect(isRefusal({ code: "P0002", message: "This FOB or TimeMoto ID is not registered to anyone" })).toBe(true);
    expect(isRefusal({ code: "42501", message: "This login cannot use the break kiosk" })).toBe(true);
  });
  it("no connection, a time limit or no code at all leaves it unknown", () => {
    expect(isRefusal({ message: "TypeError: Failed to fetch" })).toBe(false);
    expect(isRefusal({ code: "", message: "signal is aborted without reason" })).toBe(false);
    expect(isRefusal({ code: "20", message: "AbortError" })).toBe(false);
    expect(isRefusal({ message: "something odd" })).toBe(false);
    expect(isRefusal(null)).toBe(false);
  });
});

describe("savedAfterAll (audit 26/12/2026, H3)", () => {
  it("the state moved the way the punch moves it: saved", () => {
    expect(savedAfterAll("break_start", "in", { state: "break" })).toBe("saved");
    expect(savedAfterAll("break_start", "off", { state: "break" })).toBe("saved");
    expect(savedAfterAll("break_end", "break", { state: "in" })).toBe("saved");
    expect(savedAfterAll("break_end", "break", { state: "off" })).toBe("saved");
    expect(savedAfterAll("clock_in", "off", { state: "in" })).toBe("saved");
    expect(savedAfterAll("clock_out", "in", { state: "off" })).toBe("saved");
  });
  it("the state is what it was: not saved, safe to pass again", () => {
    expect(savedAfterAll("break_start", "in", { state: "in" })).toBe("not_saved");
    expect(savedAfterAll("break_end", "break", { state: "break" })).toBe("not_saved");
    expect(savedAfterAll("clock_out", "in", { state: "in" })).toBe("not_saved");
  });
  it("no answer, or a move this punch does not make: unknown", () => {
    expect(savedAfterAll("break_start", "in", null)).toBe("unknown");
    expect(savedAfterAll("clock_in", "off", { state: "break" })).toBe("unknown");
  });
});
