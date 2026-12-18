import { describe, it, expect } from "vitest";
import { badgePayload, codeFromScan, newBadgeCode, writeBadgeSheet } from "./badgeSheet";

describe("break badges", () => {
  it("reads the badge QR, a bare FOB number and the keypad the same way", () => {
    expect(codeFromScan(badgePayload("2905548547"))).toBe("2905548547");
    expect(codeFromScan(" anfob:2905548547 ")).toBe("2905548547");
    expect(codeFromScan("2905548547")).toBe("2905548547");
  });

  it("makes 10-digit codes that never start with 0 and are not taken", () => {
    const seq = [0, 0, 0.5];
    let i = 0;
    const code = newBadgeCode(new Set(["1000000000"]), () => seq[i++]);
    expect(code).toBe("5500000000");
    expect(code).toMatch(/^[1-9]\d{9}$/);
  });

  it("prints a name as text, never as markup", () => {
    writeBadgeSheet(document, [{ name: "<b>Ana</b>", dept: "Gel", code: "1234567890" }]);
    const card = document.querySelector(".badge")!;
    expect(card.querySelector("b")).toBeNull();
    const texts = Array.from(card.querySelectorAll("text"), (t) => t.textContent);
    expect(texts).toContain("<b>Ana</b>");
    expect(texts).toContain("1234567890");
    expect(card.querySelector("svg path")!.getAttribute("d")).toBeTruthy();
  });
});
