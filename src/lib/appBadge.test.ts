import { describe, it, expect } from "vitest";
import { appBadgeCount } from "./appBadge";

describe("appBadgeCount", () => {
  it("is the bell's unread count when nothing waits for an answer", () => {
    expect(appBadgeCount([{ kind: "announcement" }, { kind: null }], [])).toBe(2);
  });
  it("keeps an unanswered ask on the icon after its notification was read", () => {
    expect(appBadgeCount([], ["ask-1"])).toBe(1);
  });
  it("counts an ask once while its own notification is still unread", () => {
    expect(appBadgeCount([{ kind: "overtime_new", overtime_request_id: "ask-1" }], ["ask-1", "ask-2"])).toBe(2);
  });
  it("is zero when everything is read and answered", () => {
    expect(appBadgeCount([], [])).toBe(0);
  });
});
