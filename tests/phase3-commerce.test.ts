import { describe, expect, it } from "vitest";
import {
  checkRestaurantOpenGuardrail,
  evaluateCartSafety,
  evaluateItemSafety,
  mergeEffectiveConstraints,
  type GuardrailMenuItem,
} from "@/lib/guardrails";
import {
  validateConfirmationRecord,
  type ConfirmationRecordLike,
} from "@/lib/services/checkout";
import { estimateDeliveryEta } from "@/lib/services/eta";
import { matchesSearchTokens, tokenizeSearchQuery } from "@/lib/services/search";
import {
  canCancelOrder,
  computeOrderStatusFromTimestamps,
} from "@/lib/services/simulator";
import { placeOrderSchema, updateCartLimitsSchema } from "@/lib/validation";

const safeDish: GuardrailMenuItem = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Ragi Dosa",
  diet: "veg",
  allergens: [],
  ingredients: ["ragi", "rice", "coconut"],
  pricePaise: 15900,
  isAvailable: true,
};

const jainDish: GuardrailMenuItem = {
  id: "22222222-2222-2222-2222-222222222222",
  name: "Jain Dal Tadka",
  diet: "jain",
  allergens: [],
  ingredients: ["dal", "cumin", "rice"],
  pricePaise: 24900,
  isAvailable: true,
};

const dairyDish: GuardrailMenuItem = {
  id: "33333333-3333-3333-3333-333333333333",
  name: "Paneer Curry",
  diet: "veg",
  allergens: ["dairy"],
  ingredients: ["paneer", "cream", "tomato"],
  pricePaise: 27900,
  isAvailable: true,
};

describe("Phase 3 stricter-rule merging", () => {
  it("always lets the stricter budget, diet, and allergen rules win", () => {
    const effective = mergeEffectiveConstraints(
      { diet: "veg", allergens: ["peanuts"], maxBudgetPaise: 50000 },
      { diet: "jain", allergens: ["dairy"], maxBudgetPaise: 30000, maxEtaMinutes: 35 },
    );

    expect(effective.diets).toContain("veg");
    expect(effective.diets).toContain("jain");
    expect(effective.allergens).toEqual(expect.arrayContaining(["peanuts", "dairy"]));
    expect(effective.maxBudgetPaise).toBe(30000);
    expect(effective.maxEtaMinutes).toBe(35);

    // Looser cart budget cannot override stricter profile budget
    const looser = mergeEffectiveConstraints(
      { diet: "veg", allergens: ["peanuts"], maxBudgetPaise: 50000 },
      { maxBudgetPaise: 90000 },
    );
    expect(looser.maxBudgetPaise).toBe(50000);
  });

  it("blocks items violating cart-stated stricter diet or allergens", () => {
    const profile = { diet: "veg" as const, allergens: [], maxBudgetPaise: 60000 };
    const cartLimits = { diet: "jain" as const, allergens: ["dairy"] };

    expect(evaluateItemSafety(profile, safeDish, cartLimits).ok).toBe(false);
    expect(evaluateItemSafety(profile, dairyDish, cartLimits).ok).toBe(false);
    expect(evaluateItemSafety(profile, jainDish, cartLimits).ok).toBe(true);
  });

  it("blocks closed restaurants and ETA exceeding cart limit", () => {
    const profile = { diet: "veg" as const, allergens: [], maxBudgetPaise: 60000 };

    expect(
      checkRestaurantOpenGuardrail({ name: "Night Kitchen", isOpen: false }).ok,
    ).toBe(false);

    const closedRes = evaluateCartSafety(profile, [safeDish], 20000, undefined, {
      restaurant: { name: "Night Kitchen", isOpen: false },
      estimatedMinutes: 25,
    });
    expect(closedRes.ok).toBe(false);
    expect(closedRes.violations[0].reason).toMatch(/closed/i);

    const slowRes = evaluateCartSafety(profile, [safeDish], 20000, undefined, {
      cartLimits: { maxEtaMinutes: 20 },
      restaurant: { name: "Far Kitchen", isOpen: true },
      estimatedMinutes: 35,
    });
    expect(slowRes.ok).toBe(false);
    expect(slowRes.violations[0].reason).toMatch(/max ETA/i);
  });
});

describe("Phase 3 atomic confirmation ID rules", () => {
  const now = new Date("2026-12-25T12:00:00Z");
  const expected = {
    userId: "user-a",
    restaurantId: "rest-1",
    cartFingerprint: "fp-match",
    totalPaise: 24000,
  };
  const validRecord: ConfirmationRecordLike = {
    id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    userId: "user-a",
    restaurantId: "rest-1",
    cartFingerprint: "fp-match",
    totalPaise: 24000,
    expiresAt: new Date(now.getTime() + 60_000),
    usedAt: null,
  };

  it("accepts a fresh, unused, matching confirmation ID", () => {
    expect(validateConfirmationRecord(validRecord, expected, now).ok).toBe(true);
  });

  it("rejects expired confirmation ID", () => {
    const expired = { ...validRecord, expiresAt: new Date(now.getTime() - 1_000) };
    const res = validateConfirmationRecord(expired, expected, now);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("expired");
  });

  it("rejects reused confirmation ID", () => {
    const reused = { ...validRecord, usedAt: new Date(now.getTime() - 5_000) };
    const res = validateConfirmationRecord(reused, expected, now);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("already_used");
  });

  it("rejects confirmation ID when cart changed (items, price, or restaurant)", () => {
    const changedFp = validateConfirmationRecord(
      validRecord,
      { ...expected, cartFingerprint: "fp-other" },
      now,
    );
    expect(changedFp.ok).toBe(false);
    expect(changedFp.reason).toBe("cart_changed");

    const changedTotal = validateConfirmationRecord(
      validRecord,
      { ...expected, totalPaise: 29000 },
      now,
    );
    expect(changedTotal.ok).toBe(false);
    expect(changedTotal.reason).toBe("cart_changed");
  });

  it("rejects another user's confirmation ID", () => {
    const res = validateConfirmationRecord(
      validRecord,
      { ...expected, userId: "user-b" },
      now,
    );
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("wrong_user");
  });

  it("rejects missing confirmation ID", () => {
    const res = validateConfirmationRecord(null, expected, now);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("not_found");
  });
});

describe("Phase 3 timestamp & SIM_SPEED order lifecycle", () => {
  it("computes PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED from timestamps", () => {
    const placedAt = new Date("2026-12-25T12:00:00Z");
    const est = 30;

    expect(
      computeOrderStatusFromTimestamps(
        { placedAt, estimatedMinutes: est, storedStatus: "placed" },
        new Date(placedAt.getTime() + 1 * 60_000),
        1,
      ),
    ).toBe("PLACED");
    expect(
      computeOrderStatusFromTimestamps(
        { placedAt, estimatedMinutes: est, storedStatus: "placed" },
        new Date(placedAt.getTime() + 4 * 60_000),
        1,
      ),
    ).toBe("ACCEPTED");
    expect(
      computeOrderStatusFromTimestamps(
        { placedAt, estimatedMinutes: est, storedStatus: "placed" },
        new Date(placedAt.getTime() + 10 * 60_000),
        1,
      ),
    ).toBe("PREPARING");
    expect(
      computeOrderStatusFromTimestamps(
        { placedAt, estimatedMinutes: est, storedStatus: "placed" },
        new Date(placedAt.getTime() + 25 * 60_000),
        1,
      ),
    ).toBe("OUT_FOR_DELIVERY");
    expect(
      computeOrderStatusFromTimestamps(
        { placedAt, estimatedMinutes: est, storedStatus: "placed" },
        new Date(placedAt.getTime() + 31 * 60_000),
        1,
      ),
    ).toBe("DELIVERED");

    // With SIM_SPEED=10, 3 real minutes = 30 simulated minutes -> DELIVERED
    expect(
      computeOrderStatusFromTimestamps(
        { placedAt, estimatedMinutes: est, storedStatus: "placed" },
        new Date(placedAt.getTime() + 3 * 60_000),
        10,
      ),
    ).toBe("DELIVERED");
  });

  it("allows cancellation only while PLACED or ACCEPTED", () => {
    expect(canCancelOrder("PLACED")).toBe(true);
    expect(canCancelOrder("ACCEPTED")).toBe(true);
    expect(canCancelOrder("PREPARING")).toBe(false);
    expect(canCancelOrder("OUT_FOR_DELIVERY")).toBe(false);
    expect(canCancelOrder("DELIVERED")).toBe(false);
    expect(canCancelOrder("CANCELLED")).toBe(false);
  });

  it("computes ETA as prepMinutes + distance-based travelMinutes", () => {
    const eta = estimateDeliveryEta({ avgPrepMinutes: 18, distanceKm: 3, kitchenLoad: 1 });
    expect(eta.totalMinutes).toBe(eta.prepMinutes + eta.travelMinutes);
  });

  it("matches multi-word dish queries ignoring filler words", () => {
    expect(tokenizeSearchQuery("Ragi Dosa with Sambar")).toEqual(["ragi", "dosa", "sambar"]);
    expect(
      matchesSearchTokens(
        tokenizeSearchQuery("Ragi Dosa Sambar"),
        "Crispy Ragi Dosa with Sambar",
      ),
    ).toBe(true);
    expect(
      matchesSearchTokens(
        tokenizeSearchQuery("chicken biryani"),
        "Hyderabadi Chicken Dum Biryani",
      ),
    ).toBe(true);
    expect(
      matchesSearchTokens(
        tokenizeSearchQuery("mutton biryani"),
        "Hyderabadi Chicken Dum Biryani",
      ),
    ).toBe(false);
  });
});

describe("Phase 3 Zod validation", () => {
  it("supports confirmationId and validates cart limits", () => {
    const validUuid = "a0000000-0000-4000-8000-000000000001";
    expect(
      placeOrderSchema.safeParse({
        confirmed: true,
        confirmationId: validUuid,
      }).success,
    ).toBe(true);

    expect(
      placeOrderSchema.safeParse({
        confirmed: false,
        confirmationId: validUuid,
      }).success,
    ).toBe(false);

    const parsedLimits = updateCartLimitsSchema.safeParse({
      diet: "nonveg",
      allergens: ["peanut"],
      maxBudgetRupees: 350,
      maxEtaMinutes: 40,
    });
    expect(parsedLimits.success).toBe(true);
    if (parsedLimits.success) {
      expect(parsedLimits.data.diet).toBe("non-veg");
    }
  });
});
