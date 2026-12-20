import { describe, it, expect } from "vitest";
import { askBucket, hoursLabel, summariseMyAsks, type MyAskFacts } from "./myOvertimeSummary";

const now = new Date("2026-12-20T10:00:00");
const ask = (p: Partial<MyAskFacts["request"]> = {}): MyAskFacts["request"] =>
  ({ id: "a", status: "open", on_date: "2026-12-22", starts_at: "06:00", ends_at: "14:00", ...p });
const f = (p: Partial<MyAskFacts>): MyAskFacts => ({ request: ask(), cancelled: false, clash: false, ...p });

describe("which list an ask is in", () => {
  it("unanswered and open: needs a response", () => {
    expect(askBucket(f({}), now)).toBe("needs");
  });
  it("a yes with no booking, or on reserve, is pending — never approved", () => {
    expect(askBucket(f({ response: { answer: "yes", decision: null } }), now)).toBe("pending");
    expect(askBucket(f({ response: { answer: "yes", decision: "reserve" } }), now)).toBe("pending");
  });
  it("only an accepted booking is approved, even once the ask is closed", () => {
    expect(askBucket(f({ response: { answer: "yes", decision: "accepted" } }), now)).toBe("approved");
    expect(askBucket(f({ request: ask({ status: "closed" }), response: { answer: "yes", decision: "accepted" } }), now)).toBe("approved");
  });
  it("a cancelled booking is in no list", () => {
    expect(askBucket(f({ response: { answer: "yes", decision: "accepted" }, cancelled: true }), now)).toBeNull();
  });
  it("a no, or not needed, is declined", () => {
    expect(askBucket(f({ response: { answer: "no", decision: null } }), now)).toBe("declined");
    expect(askBucket(f({ response: { answer: "yes", decision: "declined" } }), now)).toBe("declined");
  });
  it("an ask on hours already theirs, closed, or started is not offered", () => {
    expect(askBucket(f({ clash: true }), now)).toBeNull();
    expect(askBucket(f({ request: ask({ status: "closed" }) }), now)).toBeNull();
    expect(askBucket(f({ request: ask({ on_date: "2026-12-20", starts_at: "06:00" }) }), now)).toBeNull();
  });
});

describe("the figures", () => {
  it("count hours only for pending and approved, and offers only as a number", () => {
    const s = summariseMyAsks([
      f({}),
      f({ request: ask({ id: "p" }), response: { answer: "yes", decision: "reserve" } }),
      f({ request: ask({ id: "b", starts_at: "18:00", ends_at: "06:00" }), response: { answer: "yes", decision: "accepted" } }),
    ], now);
    expect(s).toEqual({ needs: 1, pending: { shifts: 1, minutes: 480 }, approved: { shifts: 1, minutes: 720 } });
  });
  it("an approved shift that has ended is no longer 'to come'", () => {
    const s = summariseMyAsks([f({ request: ask({ on_date: "2026-12-19" }), response: { answer: "yes", decision: "accepted" } })], now);
    expect(s.approved).toEqual({ shifts: 0, minutes: 0 });
  });
  it("hours read plainly", () => {
    expect(hoursLabel(0)).toBe("0 min");
    expect(hoursLabel(480)).toBe("8h");
    expect(hoursLabel(450)).toBe("7h30");
  });
});
