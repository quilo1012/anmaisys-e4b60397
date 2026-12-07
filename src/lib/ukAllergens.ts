/** The 14 UK (FSA) allergens, for display only — stored values are never rewritten. */
export interface UkAllergen { key: string; label: string; color: string; text: string }

const DARK = "#1F2937";
const WHITE = "#FFFFFF";

export const UK_ALLERGENS: UkAllergen[] = [
  { key: "celery", label: "Celery", color: "#7CB342", text: DARK },
  { key: "gluten", label: "Cereals containing gluten", color: "#C8A165", text: DARK },
  { key: "crustaceans", label: "Crustaceans", color: "#D32F2F", text: WHITE },
  { key: "eggs", label: "Eggs", color: "#FBC02D", text: DARK },
  { key: "fish", label: "Fish", color: "#1565C0", text: WHITE },
  { key: "lupin", label: "Lupin", color: "#8E24AA", text: WHITE },
  { key: "milk", label: "Milk", color: "#90A4AE", text: DARK },
  { key: "molluscs", label: "Molluscs", color: "#00796B", text: WHITE },
  { key: "mustard", label: "Mustard", color: "#F9A825", text: DARK },
  { key: "tree_nuts", label: "Tree nuts", color: "#6D4C41", text: WHITE },
  { key: "peanuts", label: "Peanuts", color: "#BCAAA4", text: DARK },
  { key: "sesame", label: "Sesame", color: "#D7CCC8", text: DARK },
  { key: "soya", label: "Soya", color: "#2E7D32", text: WHITE },
  { key: "sulphites", label: "Sulphites", color: "#5E35B1", text: WHITE },
];

const byKey = Object.fromEntries(UK_ALLERGENS.map((a) => [a.key, a]));

const SYNONYMS: Record<string, string> = {
  celery: "celery", celeriac: "celery",
  "cereals containing gluten": "gluten",
  crustacean: "crustaceans", crustaceans: "crustaceans", shellfish: "crustaceans",
  egg: "eggs", eggs: "eggs",
  fish: "fish",
  lupin: "lupin", lupine: "lupin",
  milk: "milk", dairy: "milk", lactose: "milk",
  mollusc: "molluscs", molluscs: "molluscs", mollusk: "molluscs", mollusks: "molluscs",
  mustard: "mustard",
  nut: "tree_nuts", nuts: "tree_nuts", "tree nut": "tree_nuts", "tree nuts": "tree_nuts",
  almond: "tree_nuts", almonds: "tree_nuts", hazelnut: "tree_nuts", hazelnuts: "tree_nuts",
  walnut: "tree_nuts", walnuts: "tree_nuts", cashew: "tree_nuts", cashews: "tree_nuts",
  pecan: "tree_nuts", pecans: "tree_nuts", pistachio: "tree_nuts", pistachios: "tree_nuts",
  "brazil nut": "tree_nuts", "brazil nuts": "tree_nuts", macadamia: "tree_nuts", "macadamia nuts": "tree_nuts",
  peanut: "peanuts", peanuts: "peanuts", groundnut: "peanuts", groundnuts: "peanuts",
  sesame: "sesame", "sesame seeds": "sesame",
  soy: "soya", soya: "soya", soybean: "soya", soybeans: "soya", "soya beans": "soya",
  sulphites: "sulphites", sulphite: "sulphites", sulfites: "sulphites", sulfite: "sulphites",
  "sulphur dioxide": "sulphites", "sulfur dioxide": "sulphites",
};

const CEREALS: Record<string, string> = {
  gluten: "Gluten", wheat: "Wheat", oats: "Oats", oat: "Oats", barley: "Barley", rye: "Rye", spelt: "Spelt", kamut: "Kamut",
};

export interface UkAllergenMatch extends UkAllergen { subLabel?: string; display: string }

/** Maps a stored free-text allergen to one of the 14 UK allergens; null when unknown. */
export function ukAllergenOf(raw: string): UkAllergenMatch | null {
  const s = (raw ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return null;
  const cereal = CEREALS[s];
  if (cereal) {
    const a = byKey.gluten;
    return { ...a, subLabel: cereal, display: cereal === "Gluten" ? "Gluten" : `Gluten · ${cereal}` };
  }
  const k = SYNONYMS[s];
  if (!k) return null;
  const a = byKey[k];
  return { ...a, display: a.label };
}

/** Search helper: matches raw stored text or the UK label. */
export function allergenMatches(raw: string, q: string): boolean {
  const m = ukAllergenOf(raw);
  return raw.toLowerCase().includes(q) || (!!m && (m.label.toLowerCase().includes(q) || m.display.toLowerCase().includes(q)));
}
