import type { DietType } from "@/lib/utils";
import type { GuardrailMenuItem, GuardrailResult } from "./types";

/**
 * Compatibility matrix: user diet -> allowed item diets.
 * - jain: only jain
 * - vegan: only vegan (and jain items are checked conservatively via vegan flag)
 * - veg: veg, vegan, jain
 * - eggetarian: veg, vegan, jain, eggetarian
 * - non-veg: all
 */
const ALLOWED_DIETS: Record<DietType, DietType[]> = {
  jain: ["jain"],
  vegan: ["vegan"],
  veg: ["veg", "vegan", "jain"],
  eggetarian: ["veg", "vegan", "jain", "eggetarian"],
  "non-veg": ["veg", "vegan", "jain", "eggetarian", "non-veg"],
};

export function isDietCompatible(userDiet: DietType, itemDiet: DietType): boolean {
  return ALLOWED_DIETS[userDiet].includes(itemDiet);
}

export function checkDietGuardrail(
  userDiet: DietType,
  items: GuardrailMenuItem[],
): GuardrailResult {
  const violations: GuardrailResult["violations"] = [];

  for (const item of items) {
    if (!isDietCompatible(userDiet, item.diet)) {
      violations.push({
        category: "diet",
        itemId: item.id,
        itemName: item.name,
        severity: "block",
        reason: `"${item.name}" is ${item.diet}, which conflicts with your ${userDiet} diet preference.`,
      });
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    warnings: [],
  };
}
