import type { GuardrailMenuItem, GuardrailResult } from "./types";

const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanuts: ["peanut", "peanuts", "groundnut", "groundnuts", "moongphali"],
  tree_nuts: [
    "tree_nut",
    "tree_nuts",
    "almond",
    "almonds",
    "cashew",
    "cashews",
    "kaju",
    "walnut",
    "walnuts",
    "pistachio",
    "pistachios",
    "hazelnut",
    "pecan",
    "nuts",
    "nut",
  ],
  dairy: [
    "dairy",
    "milk",
    "cream",
    "butter",
    "ghee",
    "paneer",
    "cheese",
    "yogurt",
    "curd",
    "lactose",
    "whey",
  ],
  gluten: ["gluten", "wheat", "maida", "atta", "barley", "rye", "bread", "naan", "roti", "semolina"],
  soy: ["soy", "soya", "soybean", "tofu", "soy_sauce"],
  sesame: ["sesame", "til", "tahini"],
  eggs: ["egg", "eggs", "mayonnaise", "mayo"],
  shellfish: ["shellfish", "shrimp", "prawn", "prawns", "crab", "lobster", "mussel"],
  fish: ["fish", "salmon", "tuna", "anchovy"],
  mustard: ["mustard", "rai", "sarson"],
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replaceAll(/[\s-]+/g, "_");
  for (const [canonical, aliases] of Object.entries(ALLERGEN_SYNONYMS)) {
    if (cleaned === canonical || aliases.includes(cleaned)) {
      return canonical;
    }
  }
  return cleaned;
}

function expandTerms(canonical: string): string[] {
  const normalized = normalizeAllergen(canonical);
  const aliases = ALLERGEN_SYNONYMS[normalized] ?? [];
  return Array.from(new Set([normalized, normalized.replaceAll("_", " "), ...aliases]));
}

export function checkAllergenGuardrail(
  userAllergens: string[],
  items: GuardrailMenuItem[],
): GuardrailResult {
  const violations: GuardrailResult["violations"] = [];
  const warnings: GuardrailResult["warnings"] = [];

  if (userAllergens.length === 0) {
    return { ok: true, violations, warnings };
  }

  const normalizedUserAllergens = Array.from(new Set(userAllergens.map(normalizeAllergen)));

  for (const item of items) {
    const itemAllergenSet = new Set((item.allergens ?? []).map(normalizeAllergen));
    const ingredientText = (item.ingredients ?? []).map((i) => i.toLowerCase()).join(" ");

    for (const allergen of normalizedUserAllergens) {
      if (itemAllergenSet.has(allergen)) {
        violations.push({
          category: "allergen",
          itemId: item.id,
          itemName: item.name,
          severity: "block",
          reason: `"${item.name}" contains ${allergen.replaceAll("_", " ")}, which is on your allergen list.`,
        });
        continue;
      }

      if (ingredientText) {
        const matchedTerm = expandTerms(allergen).find((term) => {
          const escaped = term.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
          return new RegExp(`\\b${escaped}\\b`, "i").test(ingredientText);
        });
        if (matchedTerm) {
          violations.push({
            category: "allergen",
            itemId: item.id,
            itemName: item.name,
            severity: "block",
            reason: `"${item.name}" lists ingredient "${matchedTerm}", which matches your ${allergen.replaceAll("_", " ")} allergy.`,
          });
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    warnings,
  };
}
