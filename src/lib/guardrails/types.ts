import type { DietType } from "@/lib/utils";

export type GuardrailCategory = "diet" | "allergen" | "budget" | "availability";

export interface GuardrailViolation {
  category: GuardrailCategory;
  itemId?: string;
  itemName?: string;
  reason: string;
  severity: "block";
}

export interface GuardrailWarning {
  category: GuardrailCategory;
  itemId?: string;
  itemName?: string;
  message: string;
}

export interface GuardrailResult {
  ok: boolean;
  violations: GuardrailViolation[];
  warnings: GuardrailWarning[];
}

export interface GuardrailUserProfile {
  diet: DietType;
  allergens: string[];
  maxBudgetPaise: number;
}

export interface GuardrailMenuItem {
  id: string;
  name: string;
  diet: DietType;
  allergens: string[];
  ingredients?: string[];
  pricePaise: number;
  isAvailable?: boolean;
}
