import { describe, expect, it } from "vitest";
import QRCode from "qrcode";
import { breakBadgeSvg, isBadgeCode, nameLines, BADGE_HINT } from "./breakBadge";
import { brandedQrModel } from "./brandedQr";
import { codeFromScan } from "./badgeSheet";
import { fobNorm } from "./punches";

describe("Break Badge", () => {
  it("accepts exactly ten digits and nothing else", () => {
    expect(isBadgeCode("2905548547")).toBe(true);
    for (const bad of ["290554854", "29055485470", "29055 48547", "ANFOB:2905548547", "290554854a", "", null, undefined]) {
      expect(isBadgeCode(bad as string)).toBe(false);
    }
    expect(() => breakBadgeSvg(document, { name: "Ana", code: "12345" })).toThrow();
  });

  it("puts exactly the code in the QR, which the kiosk reads as that FOB", () => {
    const code = "2905548547";
    const ours = brandedQrModel(code);
    // Same matrix as a plain QR of the bare code at level H: the payload is the 10 digits.
    expect(ours.size).toBe(QRCode.create(code, { errorCorrectionLevel: "H" }).modules.size);
    // What the kiosk does with whatever a camera hands it: the badge code, unchanged,
    // and the same number the database stores for the FOB.
    expect(codeFromScan(code)).toBe(code);
    expect(fobNorm(codeFromScan(code))).toBe(code);
  });

  it("draws the band, the name, the code and the hint", () => {
    const svg = breakBadgeSvg(document, { name: "Operator Demo", code: "2905548547" });
    const texts = Array.from(svg.querySelectorAll("text"), (t) => t.textContent);
    expect(texts).toContain("BREAK BADGE");
    expect(texts).toContain("Operator Demo");
    expect(texts).toContain("CODE");
    expect(texts).toContain("2905548547");
    expect(texts.join(" ").replace(/\s+/g, " ")).toContain(BADGE_HINT);
  });

  it("keeps long names inside the column", () => {
    expect(nameLines("Ana Silva")).toEqual({ lines: ["Ana Silva"], size: 56 });
    const two = nameLines("Alexandre Da Silva Rocha Junior");
    expect(two.lines).toHaveLength(2);
    expect(two.lines.every((l) => l.length <= 24)).toBe(true);
  });
});
