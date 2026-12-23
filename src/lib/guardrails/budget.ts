import { formatINR } from "@/lib/utils";
import type { GuardrailResult } from "./types";

export const BUDGET_WARNING_RATIO = 0.85;

export function checkBudgetGuardrail(
  totalPaise: number,
  maxBudgetPaise: number,
  overrideBudgetPaise?: number,
): GuardrailResult {
  const effectiveCap = overrideBudgetPaise ?? maxBudgetPaise;
  const violations: GuardrailResult["violations"] = [];
  const warnings: GuardrailResult["warnings"] = [];

  if (effectiveCap <= 0) {
    return { ok: true, violations, warnings };
  }

  if (totalPaise > effectiveCap) {
    violations.push({
      category: "budget",
      severity: "block",
      reason: `Order total ${formatINR(totalPaise)} exceeds your budget cap of ${formatINR(effectiveCap)} by ${formatINR(totalPaise - effectiveCap)}.`,
    });
  } else if (totalPaise >= Math.round(effectiveCap * BUDGET_WARNING_RATIO)) {
    warnings.push({
      category: "budget",
      message: `Order total ${formatINR(totalPaise)} is close to your ${formatINR(effectiveCap)} budget cap.`,
    });
  }

  return {
    ok: violations.length === 0,
    violations,
    warnings,
  };
}
