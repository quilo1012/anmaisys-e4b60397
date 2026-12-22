import { describe, expect, it } from "vitest";
import { isRepeatPass, kioskErrorText, REPEAT_PASS_MS } from "./kioskFeedback";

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
  it("the database's own refusals pass through as written", () => {
    expect(kioskErrorText("Already on a break")).toBe("Already on a break");
    expect(kioskErrorText("Not on a break")).toBe("Not on a break");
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
