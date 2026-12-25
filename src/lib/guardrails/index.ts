import { checkAllergenGuardrail, normalizeAllergen } from "./allergens";
import { checkBudgetGuardrail } from "./budget";
import { checkDietGuardrail } from "./diet";
import type { DietType } from "@/lib/utils";
import type {
  GuardrailMenuItem,
  GuardrailResult,
  GuardrailUserProfile,
} from "./types";

export * from "./types";
export * from "./diet";
export * from "./allergens";
export * from "./budget";

export interface CartStatedLimits {
  diet?: DietType | null;
  allergens?: string[] | null;
  maxBudgetPaise?: number | null;
  spice?: "mild" | "medium" | "spicy" | null;
  maxEtaMinutes?: number | null;
}

export interface EffectiveConstraints {
  diets: DietType[];
  allergens: string[];
  maxBudgetPaise: number;
  maxEtaMinutes: number | null;
  spice: "mild" | "medium" | "spicy" | null;
}

/**
 * Merges the user's saved profile with session/cart-level limits stated in chat.
 * The stricter rule ALWAYS wins:
 * - diets: item must satisfy BOTH profile diet and stated diet
 * - allergens: union of profile + stated allergens
 * - budget: minimum of positive caps
 */
export function mergeEffectiveConstraints(
  profile: GuardrailUserProfile,
  cartLimits?: CartStatedLimits | null,
): EffectiveConstraints {
  const diets: DietType[] = [profile.diet];
  if (cartLimits?.diet && !diets.includes(cartLimits.diet)) {
    diets.push(cartLimits.diet);
  }

  const allergens = Array.from(
    new Set([...profile.allergens, ...(cartLimits?.allergens ?? [])].map(normalizeAllergen).filter(Boolean)),
  );

  const positiveBudgets = [profile.maxBudgetPaise, cartLimits?.maxBudgetPaise ?? 0].filter(
    (v) => typeof v === "number" && v > 0,
  );
  const maxBudgetPaise = positiveBudgets.length > 0 ? Math.min(...positiveBudgets) : 0;

  const maxEtaMinutes =
    cartLimits?.maxEtaMinutes && cartLimits.maxEtaMinutes > 0 ? cartLimits.maxEtaMinutes : null;

  return {
    diets,
    allergens,
    maxBudgetPaise,
    maxEtaMinutes,
    spice: cartLimits?.spice ?? null,
  };
}

export function checkRestaurantOpenGuardrail(restaurant: {
  name: string;
  isOpen: boolean;
}): GuardrailResult {
  if (!restaurant.isOpen) {
    return {
      ok: false,
      violations: [
        {
          category: "availability",
          itemName: restaurant.name,
          severity: "block",
          reason: `"${restaurant.name}" is currently closed and not accepting orders.`,
        },
      ],
      warnings: [],
    };
  }
  return { ok: true, violations: [], warnings: [] };
}

export function evaluateItemSafety(
  profile: GuardrailUserProfile,
  item: GuardrailMenuItem,
  cartLimits?: CartStatedLimits | null,
): GuardrailResult {
  const violations: GuardrailResult["violations"] = [];
  const warnings: GuardrailResult["warnings"] = [];
  const effective = mergeEffectiveConstraints(profile, cartLimits);

  if (item.isAvailable === false) {
    violations.push({
      category: "availability",
      itemId: item.id,
      itemName: item.name,
      severity: "block",
      reason: `"${item.name}" is currently unavailable.`,
    });
  }

  for (const diet of effective.diets) {
    const dietResult = checkDietGuardrail(diet, [item]);
    violations.push(...dietResult.violations);
    warnings.push(...dietResult.warnings);
  }

  const allergenResult = checkAllergenGuardrail(effective.allergens, [item]);
  violations.push(...allergenResult.violations);
  warnings.push(...allergenResult.warnings);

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
  options?: {
    cartLimits?: CartStatedLimits | null;
    restaurant?: { name: string; isOpen: boolean } | null;
    estimatedMinutes?: number | null;
  },
): GuardrailResult {
  const violations: GuardrailResult["violations"] = [];
  const warnings: GuardrailResult["warnings"] = [];

  const mergedLimits: CartStatedLimits = {
    ...options?.cartLimits,
    maxBudgetPaise:
      overrideBudgetPaise !== undefined
        ? options?.cartLimits?.maxBudgetPaise && options.cartLimits.maxBudgetPaise > 0
          ? Math.min(options.cartLimits.maxBudgetPaise, overrideBudgetPaise)
          : overrideBudgetPaise
        : options?.cartLimits?.maxBudgetPaise,
  };
  const effective = mergeEffectiveConstraints(profile, mergedLimits);

  if (options?.restaurant) {
    const openResult = checkRestaurantOpenGuardrail(options.restaurant);
    violations.push(...openResult.violations);
  }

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

  for (const diet of effective.diets) {
    const dietResult = checkDietGuardrail(diet, items);
    violations.push(...dietResult.violations);
    warnings.push(...dietResult.warnings);
  }

  const allergenResult = checkAllergenGuardrail(effective.allergens, items);
  violations.push(...allergenResult.violations);
  warnings.push(...allergenResult.warnings);

  const budgetResult = checkBudgetGuardrail(totalPaise, effective.maxBudgetPaise);
  violations.push(...budgetResult.violations);
  warnings.push(...budgetResult.warnings);

  if (
    effective.maxEtaMinutes !== null &&
    typeof options?.estimatedMinutes === "number" &&
    options.estimatedMinutes > effective.maxEtaMinutes
  ) {
    violations.push({
      category: "availability",
      severity: "block",
      reason: `Estimated delivery time (${options.estimatedMinutes} min) exceeds your max ETA limit of ${effective.maxEtaMinutes} min.`,
    });
  }

  return {
    ok: violations.length === 0,
    violations,
    warnings,
  };
}
