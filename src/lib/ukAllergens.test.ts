import { describe, it, expect } from "vitest";
import { ukAllergenOf, UK_ALLERGENS } from "./ukAllergens";

describe("ukAllergenOf", () => {
  it("has the 14 FSA allergens", () => expect(UK_ALLERGENS).toHaveLength(14));
  it("Milk", () => expect(ukAllergenOf("Milk")?.label).toBe("Milk"));
  it("Egg → Eggs", () => expect(ukAllergenOf(" egg ")?.label).toBe("Eggs"));
  it("Soya", () => expect(ukAllergenOf("Soya")?.label).toBe("Soya"));
  it("Oats → cereals with sub-label", () => {
    const m = ukAllergenOf("Oats");
    expect(m?.label).toBe("Cereals containing gluten");
    expect(m?.display).toBe("Gluten · Oats");
  });
  it("Wheat → cereals", () => expect(ukAllergenOf("Wheat")?.display).toBe("Gluten · Wheat"));
  it("Gluten → cereals", () => expect(ukAllergenOf("GLUTEN")?.label).toBe("Cereals containing gluten"));
  it("Fish", () => expect(ukAllergenOf("Fish")?.label).toBe("Fish"));
  it("Celery", () => expect(ukAllergenOf("Celery")?.label).toBe("Celery"));
  it("unknown → null", () => expect(ukAllergenOf("Banana")).toBeNull());
});

/** WCAG 2.1 relative luminance of a #RRGGBB colour. */
function relativeLuminance(hex: string): number {
  const h = hex.replace("#", "");
  const channel = (i: number) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

/** WCAG 2.1 contrast ratio between two colours: 1 (identical) to 21 (black on white). */
function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("UK_ALLERGENS badge contrast", () => {
  it("every badge passes WCAG AA 4.5:1 between its colour and its text", () => {
    const failing = UK_ALLERGENS.filter((a) => contrastRatio(a.color, a.text) < 4.5)
      .map((a) => `${a.key} ${a.color}/${a.text} = ${contrastRatio(a.color, a.text).toFixed(2)}`);
    expect(failing).toEqual([]);
  });

  it("computes black-on-white as 21:1 and white-on-white as 1:1", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBe(1);
  });
});
