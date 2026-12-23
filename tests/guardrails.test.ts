import { describe, expect, it } from "vitest";
import {
  checkAllergenGuardrail,
  checkBudgetGuardrail,
  checkDietGuardrail,
  evaluateCartSafety,
  evaluateItemSafety,
  isDietCompatible,
  normalizeAllergen,
} from "@/lib/guardrails";
import type { GuardrailMenuItem } from "@/lib/guardrails/types";

const chickenBiryani: GuardrailMenuItem = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Hyderabadi Chicken Dum Biryani",
  diet: "non-veg",
  allergens: ["dairy"],
  ingredients: ["chicken", "basmati rice", "yogurt"],
  pricePaise: 32900,
  isAvailable: true,
};

const peanutPoha: GuardrailMenuItem = {
  id: "22222222-2222-2222-2222-222222222222",
  name: "Indori Peanut Poha",
  diet: "vegan",
  allergens: ["peanuts", "mustard"],
  ingredients: ["poha", "peanuts", "mustard seeds"],
  pricePaise: 13900,
  isAvailable: true,
};

const hiddenCashewCurry: GuardrailMenuItem = {
  id: "33333333-3333-3333-3333-333333333333",
  name: "Royal Korma",
  diet: "veg",
  allergens: [],
  ingredients: ["vegetables", "kaju paste", "tomato", "cream"],
  pricePaise: 27900,
  isAvailable: true,
};

const safeMilletBowl: GuardrailMenuItem = {
  id: "44444444-4444-4444-4444-444444444444",
  name: "Foxtail Millet Dal Khichdi",
  diet: "vegan",
  allergens: [],
  ingredients: ["foxtail millet", "moong dal", "carrot", "cumin"],
  pricePaise: 21900,
  isAvailable: true,
};

describe("Diet guardrail", () => {
  it("enforces diet compatibility matrix strictly", () => {
    expect(isDietCompatible("veg", "veg")).toBe(true);
    expect(isDietCompatible("veg", "vegan")).toBe(true);
    expect(isDietCompatible("veg", "jain")).toBe(true);
    expect(isDietCompatible("veg", "eggetarian")).toBe(false);
    expect(isDietCompatible("veg", "non-veg")).toBe(false);

    expect(isDietCompatible("vegan", "veg")).toBe(false);
    expect(isDietCompatible("jain", "vegan")).toBe(false);
    expect(isDietCompatible("non-veg", "non-veg")).toBe(true);
  });

  it("blocks non-veg item for veg user", () => {
    const res = checkDietGuardrail("veg", [chickenBiryani]);
    expect(res.ok).toBe(false);
    expect(res.violations).toHaveLength(1);
    expect(res.violations[0].category).toBe("diet");
  });
});

describe("Allergen guardrail", () => {
  it("normalizes common Indian and English allergen aliases", () => {
    expect(normalizeAllergen("groundnuts")).toBe("peanuts");
    expect(normalizeAllergen("kaju")).toBe("tree_nuts");
    expect(normalizeAllergen("paneer")).toBe("dairy");
  });

  it("blocks items with declared allergens", () => {
    const res = checkAllergenGuardrail(["peanuts"], [peanutPoha]);
    expect(res.ok).toBe(false);
    expect(res.violations[0].category).toBe("allergen");
  });

  it("catches undeclared allergens inside ingredient lists", () => {
    const res = checkAllergenGuardrail(["tree_nuts", "dairy"], [hiddenCashewCurry]);
    expect(res.ok).toBe(false);
    expect(res.violations.length).toBe(2);
  });
});

describe("Budget guardrail", () => {
  it("warns near budget cap and blocks when exceeded", () => {
    const warnRes = checkBudgetGuardrail(45000, 50000);
    expect(warnRes.ok).toBe(true);
    expect(warnRes.warnings).toHaveLength(1);

    const blockRes = checkBudgetGuardrail(55000, 50000);
    expect(blockRes.ok).toBe(false);
    expect(blockRes.violations[0].category).toBe("budget");
  });
});

describe("Combined safety checks", () => {
  it("allows safe item within budget", () => {
    const profile = { diet: "vegan" as const, allergens: ["peanuts", "dairy"], maxBudgetPaise: 40000 };
    expect(evaluateItemSafety(profile, safeMilletBowl).ok).toBe(true);
    expect(evaluateCartSafety(profile, [safeMilletBowl], 26000).ok).toBe(true);
  });

  it("blocks unavailable items", () => {
    const profile = { diet: "vegan" as const, allergens: [], maxBudgetPaise: 40000 };
    const result = evaluateItemSafety(profile, { ...safeMilletBowl, isAvailable: false });
    expect(result.ok).toBe(false);
    expect(result.violations[0].category).toBe("availability");
  });
});
