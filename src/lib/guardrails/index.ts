import { checkAllergenGuardrail } from "./allergens";
import { checkBudgetGuardrail } from "./budget";
import { checkDietGuardrail } from "./diet";
import type {
  GuardrailMenuItem,
  GuardrailResult,
  GuardrailUserProfile,
} from "./types";

export * from "./types";
export * from "./diet";
export * from "./allergens";
export * from "./budget";

export function evaluateItemSafety(
  profile: GuardrailUserProfile,
  item: GuardrailMenuItem,
): GuardrailResult {
  const violations: GuardrailResult["violations"] = [];
  const warnings: GuardrailResult["warnings"] = [];

  if (item.isAvailable === false) {
    violations.push({
      category: "availability",
      itemId: item.id,
      itemName: item.name,
      severity: "block",
      reason: `"${item.name}" is currently unavailable.`,
    });
  }

  const dietResult = checkDietGuardrail(profile.diet, [item]);
  const allergenResult = checkAllergenGuardrail(profile.allergens, [item]);

  violations.push(...dietResult.violations, ...allergenResult.violations);
  warnings.push(...dietResult.warnings, ...allergenResult.warnings);

  return {
    ok: violations.length === 0,
    violations,
    warnings,
  };
}

export function evaluateCartSafety(
  profile: GuardrailUserProfile,
  items: GuardrailMenuItem[],
  totalPaise: number,
  overrideBudgetPaise?: number,
): GuardrailResult {
  const violations: GuardrailResult["violations"] = [];
  const warnings: GuardrailResult["warnings"] = [];

  for (const item of items) {
    if (item.isAvailable === false) {
      violations.push({
        category: "availability",
        itemId: item.id,
        itemName: item.name,
        severity: "block",
        reason: `"${item.name}" is currently unavailable.`,
      });
    }
  }

  const dietResult = checkDietGuardrail(profile.diet, items);
  const allergenResult = checkAllergenGuardrail(profile.allergens, items);
  const budgetResult = checkBudgetGuardrail(
    totalPaise,
    profile.maxBudgetPaise,
    overrideBudgetPaise,
  );

  violations.push(
    ...dietResult.violations,
    ...allergenResult.violations,
    ...budgetResult.violations,
  );
  warnings.push(
    ...dietResult.warnings,
    ...allergenResult.warnings,
    ...budgetResult.warnings,
  );

  return {
    ok: violations.length === 0,
    violations,
    warnings,
  };
}
