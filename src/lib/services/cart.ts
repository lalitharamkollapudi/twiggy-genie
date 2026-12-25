import { and, eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { cartItems, carts, getDb, menuItems, restaurants } from "@/lib/db";
import {
  checkRestaurantOpenGuardrail,
  evaluateCartSafety,
  evaluateItemSafety,
  mergeEffectiveConstraints,
  type CartStatedLimits,
  type EffectiveConstraints,
  type GuardrailResult,
} from "@/lib/guardrails";
import { normalizeAllergen } from "@/lib/guardrails/allergens";
import type { DietType } from "@/lib/utils";
import { estimateDeliveryEta } from "./eta";
import { getUserProfile } from "./profile";

export const GST_RATE = 0.05; // 5% restaurant GST in India

export interface CartPricing {
  subtotalPaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
}

export function calculateCartPricing(
  subtotalPaise: number,
  deliveryFeePaise: number,
): CartPricing {
  if (subtotalPaise <= 0) {
    return { subtotalPaise: 0, taxPaise: 0, deliveryFeePaise: 0, totalPaise: 0 };
  }
  const taxPaise = Math.round(subtotalPaise * GST_RATE);
  return {
    subtotalPaise,
    taxPaise,
    deliveryFeePaise,
    totalPaise: subtotalPaise + taxPaise + deliveryFeePaise,
  };
}

export interface CartLineView {
  cartItemId: string;
  menuItemId: string;
  name: string;
  diet: DietType;
  allergens: string[];
  ingredients: string[];
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  notes: string;
  isAvailable: boolean;
}

export interface CartView {
  cartId: string;
  userId: string;
  restaurant: {
    id: string;
    name: string;
    area: string;
    deliveryFeePaise: number;
    estimatedMinutes: number;
    isOpen: boolean;
  } | null;
  items: CartLineView[];
  pricing: CartPricing;
  deliveryAddress: string;
  instructions: string;
  cartLimits: CartStatedLimits;
  effectiveConstraints: EffectiveConstraints;
  guardrails: GuardrailResult;
  budgetCapPaise: number;
  fingerprint: string;
}

export function computeCartFingerprint(
  restaurantId: string | null,
  items: Array<{ menuItemId: string; quantity: number; unitPricePaise: number }>,
  totalPaise: number,
): string {
  const canonical = JSON.stringify({
    restaurantId,
    items: [...items]
      .sort((a, b) => a.menuItemId.localeCompare(b.menuItemId))
      .map((i) => `${i.menuItemId}:${i.quantity}:${i.unitPricePaise}`),
    totalPaise,
  });
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

async function ensureCart(userId: string, defaultAddress: string) {
  const db = getDb();
  const [existing] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(carts)
    .values({ userId, deliveryAddress: defaultAddress })
    .onConflictDoNothing()
    .returning();

  if (created) return created;
  const [refetched] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  return refetched;
}

export async function getCart(userId: string): Promise<CartView> {
  const db = getDb();
  const profile = await getUserProfile(userId);
  const userDiet: DietType = profile?.diet ?? "veg";
  const userAllergens = profile?.allergens ?? [];
  const profileBudgetPaise = profile?.maxBudgetPaise ?? 60000;

  const cart = await ensureCart(userId, profile?.deliveryAddress ?? "");
  const cartLimits: CartStatedLimits = {
    diet: cart.limitDiet ?? null,
    allergens: cart.limitAllergens ?? [],
    maxBudgetPaise: cart.limitMaxBudgetPaise ?? null,
    spice: cart.limitSpice ?? null,
    maxEtaMinutes: cart.limitMaxEtaMinutes ?? null,
  };
  const effectiveConstraints = mergeEffectiveConstraints(
    { diet: userDiet, allergens: userAllergens, maxBudgetPaise: profileBudgetPaise },
    cartLimits,
  );

  const rows = await db
    .select({
      cartItemId: cartItems.id,
      quantity: cartItems.quantity,
      notes: cartItems.notes,
      menuItemId: menuItems.id,
      name: menuItems.name,
      diet: menuItems.diet,
      allergens: menuItems.allergens,
      ingredients: menuItems.ingredients,
      unitPricePaise: menuItems.pricePaise,
      isAvailable: menuItems.isAvailable,
      restaurantId: menuItems.restaurantId,
    })
    .from(cartItems)
    .innerJoin(menuItems, eq(cartItems.menuItemId, menuItems.id))
    .where(eq(cartItems.cartId, cart.id));

  let restaurantInfo: CartView["restaurant"] = null;
  const effectiveRestaurantId = rows[0]?.restaurantId ?? cart.restaurantId;

  if (effectiveRestaurantId) {
    const [r] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, effectiveRestaurantId))
      .limit(1);
    if (r) {
      const totalQty = rows.reduce((sum, item) => sum + item.quantity, 0);
      const eta = estimateDeliveryEta({
        avgPrepMinutes: r.avgPrepMinutes,
        distanceKm: r.distanceKm,
        kitchenLoad: r.kitchenLoad,
        itemCount: totalQty || 1,
      });
      restaurantInfo = {
        id: r.id,
        name: r.name,
        area: r.area,
        deliveryFeePaise: r.deliveryFeePaise,
        estimatedMinutes: eta.totalMinutes,
        isOpen: r.isOpen,
      };
    }
  }

  const lines: CartLineView[] = rows.map((row) => ({
    cartItemId: row.cartItemId,
    menuItemId: row.menuItemId,
    name: row.name,
    diet: row.diet,
    allergens: row.allergens,
    ingredients: row.ingredients,
    unitPricePaise: row.unitPricePaise,
    quantity: row.quantity,
    lineTotalPaise: row.unitPricePaise * row.quantity,
    notes: row.notes,
    isAvailable: row.isAvailable,
  }));

  const subtotalPaise = lines.reduce((sum, l) => sum + l.lineTotalPaise, 0);
  const pricing = calculateCartPricing(
    subtotalPaise,
    restaurantInfo?.deliveryFeePaise ?? 0,
  );

  const guardrails =
    lines.length === 0
      ? { ok: true, violations: [], warnings: [] }
      : evaluateCartSafety(
          { diet: userDiet, allergens: userAllergens, maxBudgetPaise: profileBudgetPaise },
          lines.map((l) => ({
            id: l.menuItemId,
            name: l.name,
            diet: l.diet,
            allergens: l.allergens,
            ingredients: l.ingredients,
            pricePaise: l.unitPricePaise,
            isAvailable: l.isAvailable,
          })),
          pricing.totalPaise,
          undefined,
          {
            cartLimits,
            restaurant: restaurantInfo
              ? { name: restaurantInfo.name, isOpen: restaurantInfo.isOpen }
              : null,
            estimatedMinutes: restaurantInfo?.estimatedMinutes ?? null,
          },
        );

  return {
    cartId: cart.id,
    userId,
    restaurant: restaurantInfo,
    items: lines,
    pricing,
    deliveryAddress: cart.deliveryAddress || profile?.deliveryAddress || "",
    instructions: cart.instructions,
    cartLimits,
    effectiveConstraints,
    guardrails,
    budgetCapPaise: effectiveConstraints.maxBudgetPaise || profileBudgetPaise,
    fingerprint: computeCartFingerprint(
      restaurantInfo?.id ?? null,
      lines,
      pricing.totalPaise,
    ),
  };
}

export const viewCart = getCart;

export async function setCartLimits(
  userId: string,
  limits: CartStatedLimits,
): Promise<CartView> {
  const db = getDb();
  const profile = await getUserProfile(userId);
  const cart = await ensureCart(userId, profile?.deliveryAddress ?? "");

  const mergedAllergens =
    limits.allergens !== undefined
      ? Array.from(
          new Set(
            [...(cart.limitAllergens ?? []), ...(limits.allergens ?? [])]
              .map(normalizeAllergen)
              .filter(Boolean),
          ),
        )
      : cart.limitAllergens ?? [];

  await db
    .update(carts)
    .set({
      limitDiet: limits.diet !== undefined ? limits.diet : cart.limitDiet,
      limitAllergens: mergedAllergens,
      limitMaxBudgetPaise:
        limits.maxBudgetPaise !== undefined
          ? limits.maxBudgetPaise
          : cart.limitMaxBudgetPaise,
      limitSpice: limits.spice !== undefined ? limits.spice : cart.limitSpice,
      limitMaxEtaMinutes:
        limits.maxEtaMinutes !== undefined
          ? limits.maxEtaMinutes
          : cart.limitMaxEtaMinutes,
      updatedAt: new Date(),
    })
    .where(and(eq(carts.id, cart.id), eq(carts.userId, userId)));

  return getCart(userId);
}

export interface AddToCartResult {
  ok: boolean;
  error?: string;
  guardrails?: GuardrailResult;
  cart?: CartView;
}

export async function addItemToCart(
  userId: string,
  input: {
    menuItemId: string;
    quantity: number;
    notes?: string;
    replaceRestaurant?: boolean;
  },
): Promise<AddToCartResult> {
  const db = getDb();
  const profile = await getUserProfile(userId);
  if (!profile) return { ok: false, error: "User profile not found." };

  const [item] = await db
    .select()
    .from(menuItems)
    .where(eq(menuItems.id, input.menuItemId))
    .limit(1);
  if (!item) return { ok: false, error: "Menu item not found." };

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, item.restaurantId))
    .limit(1);
  if (!restaurant) return { ok: false, error: "Restaurant not found." };

  const openCheck = checkRestaurantOpenGuardrail({
    name: restaurant.name,
    isOpen: restaurant.isOpen,
  });
  if (!openCheck.ok) {
    return {
      ok: false,
      error: openCheck.violations.map((v) => v.reason).join(" "),
      guardrails: openCheck,
    };
  }

  const cart = await ensureCart(userId, profile.deliveryAddress);
  const cartLimits: CartStatedLimits = {
    diet: cart.limitDiet ?? null,
    allergens: cart.limitAllergens ?? [],
    maxBudgetPaise: cart.limitMaxBudgetPaise ?? null,
    spice: cart.limitSpice ?? null,
    maxEtaMinutes: cart.limitMaxEtaMinutes ?? null,
  };

  const itemSafety = evaluateItemSafety(
    {
      diet: profile.diet,
      allergens: profile.allergens,
      maxBudgetPaise: profile.maxBudgetPaise,
    },
    {
      id: item.id,
      name: item.name,
      diet: item.diet,
      allergens: item.allergens,
      ingredients: item.ingredients,
      pricePaise: item.pricePaise,
      isAvailable: item.isAvailable,
    },
    cartLimits,
  );

  if (!itemSafety.ok) {
    return {
      ok: false,
      error: itemSafety.violations.map((v) => v.reason).join(" "),
      guardrails: itemSafety,
    };
  }

  if (cart.restaurantId && cart.restaurantId !== item.restaurantId) {
    const existingItems = await db
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));

    if (existingItems.length > 0) {
      if (!input.replaceRestaurant) {
        return {
          ok: false,
          error:
            "Your cart already contains items from another restaurant. Only one restaurant is allowed per cart — clear it or set replaceRestaurant=true.",
        };
      }
      await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }
  }

  await db
    .update(carts)
    .set({ restaurantId: item.restaurantId, updatedAt: new Date() })
    .where(and(eq(carts.id, cart.id), eq(carts.userId, userId)));

  const [existingLine] = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.menuItemId, item.id)))
    .limit(1);

  if (existingLine) {
    await db
      .update(cartItems)
      .set({
        quantity: existingLine.quantity + input.quantity,
        notes: input.notes ?? existingLine.notes,
      })
      .where(eq(cartItems.id, existingLine.id));
  } else {
    await db.insert(cartItems).values({
      cartId: cart.id,
      menuItemId: item.id,
      quantity: input.quantity,
      notes: input.notes ?? "",
    });
  }

  const updated = await getCart(userId);
  return { ok: true, guardrails: updated.guardrails, cart: updated };
}

export const addToCart = addItemToCart;

export async function updateCartItemQuantity(
  userId: string,
  menuItemId: string,
  quantity: number,
): Promise<CartView> {
  const db = getDb();
  const profile = await getUserProfile(userId);
  const cart = await ensureCart(userId, profile?.deliveryAddress ?? "");

  if (quantity <= 0) {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.menuItemId, menuItemId)));
  } else {
    await db
      .update(cartItems)
      .set({ quantity })
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.menuItemId, menuItemId)));
  }

  const remaining = await db
    .select()
    .from(cartItems)
    .where(eq(cartItems.cartId, cart.id));
  if (remaining.length === 0) {
    await db
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(and(eq(carts.id, cart.id), eq(carts.userId, userId)));
  }

  return getCart(userId);
}

export const updateCartItem = updateCartItemQuantity;

export async function removeFromCart(
  userId: string,
  menuItemId: string,
): Promise<CartView> {
  return updateCartItemQuantity(userId, menuItemId, 0);
}

export async function clearCart(userId: string): Promise<CartView> {
  const db = getDb();
  const profile = await getUserProfile(userId);
  const cart = await ensureCart(userId, profile?.deliveryAddress ?? "");
  await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  await db
    .update(carts)
    .set({ restaurantId: null, instructions: "", updatedAt: new Date() })
    .where(and(eq(carts.id, cart.id), eq(carts.userId, userId)));
  return getCart(userId);
}
