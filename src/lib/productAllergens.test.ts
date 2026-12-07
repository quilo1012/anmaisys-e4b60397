import { describe, expect, it } from "vitest";
import { filterAllergenProducts, productAllergenCounts, productAllergenStatus, type AllergenProduct } from "./productAllergens";

const products: AllergenProduct[] = [
  { id: "1", code: "MILK1", name: "Milk powder", active: true, allergens: ["Milk"] },
  { id: "2", code: "OAT2", name: "Oat blend", active: true, allergens: ["Oats", "Soya"] },
  { id: "3", code: "FREE3", name: "Free from blend", active: true, allergens: [] },
  { id: "4", code: "WAIT4", name: "Awaiting label", active: true, allergens: null },
  { id: "5", code: "OTHER5", name: "Other powder", active: false, allergens: ["Banana"] },
];

describe("product allergen status", () => {
  it("treats any stored allergen as an allergen alert", () => {
    expect(productAllergenStatus(["Milk"])).toBe("contains");
    expect(productAllergenStatus(["Unmapped stored text"])).toBe("contains");
  });
  it("keeps an empty confirmed list separate from not confirmed", () => {
    expect(productAllergenStatus([])).toBe("none");
    expect(productAllergenStatus(null)).toBe("not_confirmed");
    expect(productAllergenStatus(undefined)).toBe("not_confirmed");
  });
  it("counts every product exactly once", () => {
    expect(productAllergenCounts(products)).toEqual({ all: 5, contains: 3, not_confirmed: 1, none: 1 });
  });
});

describe("allergen product filters", () => {
  it("finds all products containing a selected UK allergen, including cereal sub-labels", () => {
    expect(filterAllergenProducts(products, { allergenKey: "gluten" }).map((p) => p.code)).toEqual(["OAT2"]);
    expect(filterAllergenProducts(products, { allergenKey: "soya" }).map((p) => p.code)).toEqual(["OAT2"]);
  });
  it("filters allergen alerts without hiding unknown stored allergen text", () => {
    expect(filterAllergenProducts(products, { status: "contains" }).map((p) => p.code)).toEqual(["MILK1", "OAT2", "OTHER5"]);
  });
  it("filters not-confirmed and confirmed-none products", () => {
    expect(filterAllergenProducts(products, { status: "not_confirmed" }).map((p) => p.code)).toEqual(["WAIT4"]);
    expect(filterAllergenProducts(products, { status: "none" }).map((p) => p.code)).toEqual(["FREE3"]);
  });
  it("searches stored text, UK labels, SKU and product name", () => {
    expect(filterAllergenProducts(products, { search: "cereals containing gluten" }).map((p) => p.code)).toEqual(["OAT2"]);
    expect(filterAllergenProducts(products, { search: "banana" }).map((p) => p.code)).toEqual(["OTHER5"]);
    expect(filterAllergenProducts(products, { search: "milk1" }).map((p) => p.code)).toEqual(["MILK1"]);
    expect(filterAllergenProducts(products, { search: "awaiting label" }).map((p) => p.code)).toEqual(["WAIT4"]);
  });
});
