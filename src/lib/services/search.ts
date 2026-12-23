import { eq } from "drizzle-orm";
import { getDb, menuItems, restaurants } from "@/lib/db";
import {
  evaluateItemSafety,
  type GuardrailResult,
  type GuardrailUserProfile,
} from "@/lib/guardrails";
import type { DietType } from "@/lib/utils";
import { estimateDeliveryEta } from "./eta";

export interface SearchRestaurantsParams {
  query?: string;
  cuisine?: string;
  area?: string;
  maxPricePaise?: number;
  diet?: DietType;
  onlySafe?: boolean;
  limit?: number;
}

export interface SafeMenuItemResult {
  id: string;
  restaurantId: string;
  restaurantName: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  pricePaise: number;
  diet: DietType;
  allergens: string[];
  ingredients: string[];
  spiceLevel: "mild" | "medium" | "spicy";
  calories: number | null;
  isAvailable: boolean;
  safety: GuardrailResult;
}

export interface RestaurantSearchResult {
  id: string;
  slug: string;
  name: string;
  description: string;
  cuisines: string[];
  area: string;
  city: string;
  rating: number;
  distanceKm: number;
  avgPrepMinutes: number;
  deliveryFeePaise: number;
  estimatedMinutes: number;
  isVegOnly: boolean;
  isOpen: boolean;
  matchingItems: SafeMenuItemResult[];
}

export async function searchRestaurantsAndMenu(
  params: SearchRestaurantsParams,
  userProfile?: GuardrailUserProfile,
): Promise<RestaurantSearchResult[]> {
  const db = getDb();
  const allRestaurants = await db.select().from(restaurants);
  const allItems = await db.select().from(menuItems);

  const itemsByRestaurant = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const list = itemsByRestaurant.get(item.restaurantId) ?? [];
    list.push(item);
    itemsByRestaurant.set(item.restaurantId, list);
  }

  const q = params.query?.trim().toLowerCase() ?? "";
  const cuisine = params.cuisine?.trim().toLowerCase() ?? "";
  const area = params.area?.trim().toLowerCase() ?? "";
  const effectiveProfile: GuardrailUserProfile | undefined = userProfile
    ? {
        ...userProfile,
        diet: params.diet ?? userProfile.diet,
      }
    : params.diet
      ? { diet: params.diet, allergens: [], maxBudgetPaise: params.maxPricePaise ?? 0 }
      : undefined;

  const results: RestaurantSearchResult[] = [];

  for (const r of allRestaurants) {
    if (area && !r.area.toLowerCase().includes(area) && !r.city.toLowerCase().includes(area)) {
      continue;
    }
    if (cuisine && !r.cuisines.some((c) => c.toLowerCase().includes(cuisine))) {
      continue;
    }

    const rMatchesQuery =
      !q ||
      r.name.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.cuisines.some((c) => c.toLowerCase().includes(q)) ||
      r.area.toLowerCase().includes(q);

    const rawItems = itemsByRestaurant.get(r.id) ?? [];
    const annotated: SafeMenuItemResult[] = [];

    for (const item of rawItems) {
      if (params.maxPricePaise !== undefined && item.pricePaise > params.maxPricePaise) {
        continue;
      }

      const itemMatchesQuery =
        !q ||
        rMatchesQuery ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.ingredients.some((ing) => ing.toLowerCase().includes(q));

      if (!itemMatchesQuery) continue;

      const safety: GuardrailResult = effectiveProfile
        ? evaluateItemSafety(effectiveProfile, {
            id: item.id,
            name: item.name,
            diet: item.diet,
            allergens: item.allergens,
            ingredients: item.ingredients,
            pricePaise: item.pricePaise,
            isAvailable: item.isAvailable,
          })
        : { ok: true, violations: [], warnings: [] };

      if (params.onlySafe && !safety.ok) continue;

      annotated.push({
        id: item.id,
        restaurantId: r.id,
        restaurantName: r.name,
        slug: item.slug,
        name: item.name,
        description: item.description,
        category: item.category,
        pricePaise: item.pricePaise,
        diet: item.diet,
        allergens: item.allergens,
        ingredients: item.ingredients,
        spiceLevel: item.spiceLevel,
        calories: item.calories,
        isAvailable: item.isAvailable,
        safety,
      });
    }

    if (annotated.length === 0 && (q || params.onlySafe || params.maxPricePaise !== undefined)) {
      continue;
    }

    const eta = estimateDeliveryEta({
      avgPrepMinutes: r.avgPrepMinutes,
      distanceKm: r.distanceKm,
      kitchenLoad: r.kitchenLoad,
    });

    results.push({
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description,
      cuisines: r.cuisines,
      area: r.area,
      city: r.city,
      rating: r.rating,
      distanceKm: r.distanceKm,
      avgPrepMinutes: r.avgPrepMinutes,
      deliveryFeePaise: r.deliveryFeePaise,
      estimatedMinutes: eta.totalMinutes,
      isVegOnly: r.isVegOnly,
      isOpen: r.isOpen,
      matchingItems: annotated,
    });
  }

  results.sort((a, b) => b.rating - a.rating);
  return results.slice(0, params.limit ?? 12);
}

export async function getRestaurantById(
  restaurantId: string,
  userProfile?: GuardrailUserProfile,
): Promise<RestaurantSearchResult | null> {
  const db = getDb();
  const [r] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);
  if (!r) return null;

  const items = await db
    .select()
    .from(menuItems)
    .where(eq(menuItems.restaurantId, restaurantId));

  const eta = estimateDeliveryEta({
    avgPrepMinutes: r.avgPrepMinutes,
    distanceKm: r.distanceKm,
    kitchenLoad: r.kitchenLoad,
  });

  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    cuisines: r.cuisines,
    area: r.area,
    city: r.city,
    rating: r.rating,
    distanceKm: r.distanceKm,
    avgPrepMinutes: r.avgPrepMinutes,
    deliveryFeePaise: r.deliveryFeePaise,
    estimatedMinutes: eta.totalMinutes,
    isVegOnly: r.isVegOnly,
    isOpen: r.isOpen,
    matchingItems: items.map((item) => ({
      id: item.id,
      restaurantId: r.id,
      restaurantName: r.name,
      slug: item.slug,
      name: item.name,
      description: item.description,
      category: item.category,
      pricePaise: item.pricePaise,
      diet: item.diet,
      allergens: item.allergens,
      ingredients: item.ingredients,
      spiceLevel: item.spiceLevel,
      calories: item.calories,
      isAvailable: item.isAvailable,
      safety: userProfile
        ? evaluateItemSafety(userProfile, {
            id: item.id,
            name: item.name,
            diet: item.diet,
            allergens: item.allergens,
            ingredients: item.ingredients,
            pricePaise: item.pricePaise,
            isAvailable: item.isAvailable,
          })
        : { ok: true, violations: [], warnings: [] },
    })),
  };
}
