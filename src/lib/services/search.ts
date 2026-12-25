import { eq } from "drizzle-orm";
import { getDb, menuItems, restaurants } from "@/lib/db";
import {
  evaluateItemSafety,
  mergeEffectiveConstraints,
  type GuardrailResult,
  type GuardrailUserProfile,
} from "@/lib/guardrails";
import { normalizeAllergen } from "@/lib/guardrails/allergens";
import type { DietType } from "@/lib/utils";
import { estimateDeliveryEta } from "./eta";

export const MAX_SEARCH_RESTAURANTS = 8;
export const MAX_MATCHING_DISHES_PER_RESTAURANT = 3;

export interface SearchRestaurantsParams {
  query?: string;
  city?: string;
  cuisine?: string;
  area?: string;
  veg?: boolean;
  maxPricePaise?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  spice?: "mild" | "medium" | "spicy";
  excludedAllergens?: string[];
  diet?: DietType;
  onlySafe?: boolean;
  includeClosed?: boolean;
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
  lat: number | null;
  lng: number | null;
  rating: number;
  distanceKm: number;
  avgPrepMinutes: number;
  prepMinutes: number;
  travelMinutes: number;
  deliveryFeePaise: number;
  estimatedMinutes: number;
  isVegOnly: boolean;
  isOpen: boolean;
  matchingItems: SafeMenuItemResult[];
}

const SEARCH_STOP_WORDS = new Set(["with", "and", "or", "the", "a", "an", "of", "in", "for", "me", "to", "my"]);

export function tokenizeSearchQuery(query: string): string[] {
  return query
    .toLowerCase()
    .replaceAll(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0 && !SEARCH_STOP_WORDS.has(token));
}

export function matchesSearchTokens(tokens: string[], ...fields: Array<string | string[] | undefined>): boolean {
  if (tokens.length === 0) return true;
  const haystack = fields
    .flatMap((f) => (Array.isArray(f) ? f : f ? [f] : []))
    .join(" ")
    .toLowerCase()
    .replaceAll(/[^a-z0-9\s]/g, " ");
  return tokens.every((token) => haystack.includes(token));
}

export async function searchRestaurants(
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
  const queryTokens = tokenizeSearchQuery(q);
  const city = params.city?.trim().toLowerCase() ?? "";
  const cuisine = params.cuisine?.trim().toLowerCase() ?? "";
  const area = params.area?.trim().toLowerCase() ?? "";

  const extraAllergens = (params.excludedAllergens ?? []).map(normalizeAllergen).filter(Boolean);
  const baseProfile: GuardrailUserProfile = userProfile ?? {
    diet: params.veg ? "veg" : params.diet ?? "non-veg",
    allergens: [],
    maxBudgetPaise: 0,
  };
  const effectiveDietOverride: DietType | undefined =
    params.diet ?? (params.veg ? "veg" : undefined);
  const effective = mergeEffectiveConstraints(baseProfile, {
    diet: effectiveDietOverride,
    allergens: extraAllergens,
    maxBudgetPaise: params.maxPricePaise,
    spice: params.spice,
    maxEtaMinutes: params.maxEtaMinutes,
  });

  const results: RestaurantSearchResult[] = [];

  for (const r of allRestaurants) {
    if (!params.includeClosed && !r.isOpen) continue;
    if (city && !r.city.toLowerCase().includes(city)) continue;
    if (area && !r.area.toLowerCase().includes(area) && !r.city.toLowerCase().includes(area)) {
      continue;
    }
    if (cuisine && !r.cuisines.some((c) => c.toLowerCase().includes(cuisine))) {
      continue;
    }
    if (params.minRating !== undefined && r.rating < params.minRating) {
      continue;
    }
    if (params.veg && !r.isVegOnly && !(itemsByRestaurant.get(r.id) ?? []).some((i) => i.diet !== "non-veg" && i.diet !== "eggetarian")) {
      continue;
    }

    const eta = estimateDeliveryEta({
      avgPrepMinutes: r.avgPrepMinutes,
      distanceKm: r.distanceKm,
      kitchenLoad: r.kitchenLoad,
    });

    if (params.maxEtaMinutes !== undefined && eta.totalMinutes > params.maxEtaMinutes) {
      continue;
    }

    const rMatchesQuery =
      queryTokens.length === 0 ||
      matchesSearchTokens(queryTokens, r.name, r.description, r.cuisines, r.area, r.city);

    const rawItems = itemsByRestaurant.get(r.id) ?? [];
    const annotated: SafeMenuItemResult[] = [];

    for (const item of rawItems) {
      if (params.maxPricePaise !== undefined && item.pricePaise > params.maxPricePaise) {
        continue;
      }
      if (params.spice && item.spiceLevel !== params.spice) {
        continue;
      }

      const itemMatchesQuery =
        queryTokens.length === 0 ||
        rMatchesQuery ||
        matchesSearchTokens(
          queryTokens,
          item.name,
          item.description,
          item.category,
          item.ingredients,
          r.name,
          r.cuisines,
        );

      if (!itemMatchesQuery) continue;

      const safety = evaluateItemSafety(
        baseProfile,
        {
          id: item.id,
          name: item.name,
          diet: item.diet,
          allergens: item.allergens,
          ingredients: item.ingredients,
          pricePaise: item.pricePaise,
          isAvailable: item.isAvailable,
        },
        {
          diet: effectiveDietOverride,
          allergens: effective.allergens,
        },
      );

      if (
        (params.onlySafe || params.veg || params.excludedAllergens?.length) &&
        !safety.ok
      ) {
        continue;
      }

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

    if (
      annotated.length === 0 &&
      (q ||
        params.onlySafe ||
        params.maxPricePaise !== undefined ||
        params.spice ||
        params.veg ||
        extraAllergens.length > 0)
    ) {
      continue;
    }

    // Prioritize safe items first, then lower price, cap at 3 matching dishes
    annotated.sort((a, b) => {
      if (a.safety.ok !== b.safety.ok) return a.safety.ok ? -1 : 1;
      return a.pricePaise - b.pricePaise;
    });

    results.push({
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description,
      cuisines: r.cuisines,
      area: r.area,
      city: r.city,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      distanceKm: r.distanceKm,
      avgPrepMinutes: r.avgPrepMinutes,
      prepMinutes: eta.prepMinutes,
      travelMinutes: eta.travelMinutes,
      deliveryFeePaise: r.deliveryFeePaise,
      estimatedMinutes: eta.totalMinutes,
      isVegOnly: r.isVegOnly,
      isOpen: r.isOpen,
      matchingItems: annotated.slice(0, MAX_MATCHING_DISHES_PER_RESTAURANT),
    });
  }

  results.sort((a, b) => b.rating - a.rating);
  const cappedLimit = Math.min(
    MAX_SEARCH_RESTAURANTS,
    Math.max(1, params.limit ?? MAX_SEARCH_RESTAURANTS),
  );
  return results.slice(0, cappedLimit);
}

export const searchRestaurantsAndMenu = searchRestaurants;

export async function getMenu(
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
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    distanceKm: r.distanceKm,
    avgPrepMinutes: r.avgPrepMinutes,
    prepMinutes: eta.prepMinutes,
    travelMinutes: eta.travelMinutes,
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

export const getRestaurantById = getMenu;
