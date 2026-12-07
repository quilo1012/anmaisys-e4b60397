import { allergenMatches, ukAllergenOf } from "./ukAllergens";

export interface AllergenProduct {
  id: string;
  code: string;
  name: string;
  category?: string | null;
  active: boolean;
  /** null = nobody has confirmed; [] = confirmed that there are none. */
  allergens?: string[] | null;
}

export type ProductAllergenStatus = "contains" | "not_confirmed" | "none";
export type ProductAllergenFilter = "all" | ProductAllergenStatus;

export function productAllergenStatus(allergens: string[] | null | undefined): ProductAllergenStatus {
  if (allergens == null) return "not_confirmed";
  return allergens.length > 0 ? "contains" : "none";
}

export function productAllergenCounts(products: readonly AllergenProduct[]) {
  const counts = { all: products.length, contains: 0, not_confirmed: 0, none: 0 };
  for (const product of products) counts[productAllergenStatus(product.allergens)] += 1;
  return counts;
}

export function filterAllergenProducts(
  products: readonly AllergenProduct[],
  options: { search?: string; status?: ProductAllergenFilter; allergenKey?: string },
): AllergenProduct[] {
  const q = (options.search ?? "").trim().toLowerCase();
  const status = options.status ?? "all";
  const allergenKey = options.allergenKey ?? "all";
  return products.filter((product) => {
    if (status !== "all" && productAllergenStatus(product.allergens) !== status) return false;
    const stored = product.allergens ?? [];
    if (allergenKey !== "all" && !stored.some((raw) => ukAllergenOf(raw)?.key === allergenKey)) return false;
    if (!q) return true;
    return product.code.toLowerCase().includes(q)
      || product.name.toLowerCase().includes(q)
      || stored.some((raw) => allergenMatches(raw, q));
  });
}
