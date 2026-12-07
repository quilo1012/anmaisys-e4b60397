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
