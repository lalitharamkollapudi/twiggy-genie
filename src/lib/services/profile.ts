import { eq } from "drizzle-orm";
import { getDb, restaurants, userPreferences, users } from "@/lib/db";
import { normalizeAllergen } from "@/lib/guardrails/allergens";
import type { DietType } from "@/lib/utils";

export interface Coordinates {
  lat: number;
  lng: number;
}

export function computeCenterCoordinates(
  points: Array<{ lat: number | null; lng: number | null }>,
): Coordinates | null {
  const valid = points.filter(
    (p): p is { lat: number; lng: number } =>
      typeof p.lat === "number" &&
      Number.isFinite(p.lat) &&
      typeof p.lng === "number" &&
      Number.isFinite(p.lng),
  );
  if (valid.length === 0) return null;

  const sumLat = valid.reduce((sum, p) => sum + p.lat, 0);
  const sumLng = valid.reduce((sum, p) => sum + p.lng, 0);
  return {
    lat: Number((sumLat / valid.length).toFixed(6)),
    lng: Number((sumLng / valid.length).toFixed(6)),
  };
}

export async function resolveCityCenterCoordinates(city: string): Promise<Coordinates | null> {
  const normalizedCity = city.trim().toLowerCase();
  if (!normalizedCity) return null;

  const db = getDb();
  const rows = await db
    .select({
      city: restaurants.city,
      lat: restaurants.lat,
      lng: restaurants.lng,
    })
    .from(restaurants);

  const cityMatches = rows.filter((r) => r.city.trim().toLowerCase() === normalizedCity);
  return computeCenterCoordinates(cityMatches);
}

export interface UserProfileView {
  userId: string;
  name: string;
  email: string;
  diet: DietType;
  allergens: string[];
  maxBudgetPaise: number;
  spicePreference: "mild" | "medium" | "spicy";
  deliveryAddress: string;
  city: string;
  lat: number | null;
  lng: number | null;
  effectiveLat: number | null;
  effectiveLng: number | null;
  coordinatesSource: "user" | "city_center" | "none";
  notes: string;
}

export async function getUserProfile(userId: string): Promise<UserProfileView | null> {
  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return null;

  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);

  const resolvedPrefs =
    prefs ??
    (
      await db
        .insert(userPreferences)
        .values({ userId })
        .onConflictDoNothing()
        .returning()
    )[0];

  const city = resolvedPrefs?.city ?? "Bengaluru";
  const userLat = resolvedPrefs?.lat ?? null;
  const userLng = resolvedPrefs?.lng ?? null;

  let effectiveLat = userLat;
  let effectiveLng = userLng;
  let coordinatesSource: UserProfileView["coordinatesSource"] =
    userLat !== null && userLng !== null ? "user" : "none";

  if (coordinatesSource === "none") {
    const center = await resolveCityCenterCoordinates(city);
    if (center) {
      effectiveLat = center.lat;
      effectiveLng = center.lng;
      coordinatesSource = "city_center";
    }
  }

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    diet: resolvedPrefs?.diet ?? "veg",
    allergens: resolvedPrefs?.allergens ?? [],
    maxBudgetPaise: resolvedPrefs?.maxBudgetPaise ?? 60000,
    spicePreference: resolvedPrefs?.spicePreference ?? "medium",
    deliveryAddress: resolvedPrefs?.deliveryAddress ?? "",
    city,
    lat: userLat,
    lng: userLng,
    effectiveLat,
    effectiveLng,
    coordinatesSource,
    notes: resolvedPrefs?.notes ?? "",
  };
}

export interface UpdateProfileInput {
  name?: string;
  diet?: DietType;
  allergens?: string[];
  maxBudgetPaise?: number;
  spicePreference?: "mild" | "medium" | "spicy";
  deliveryAddress?: string;
  city?: string;
  lat?: number | null;
  lng?: number | null;
  notes?: string;
}

export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<UserProfileView | null> {
  const db = getDb();
  if (input.name) {
    await db
      .update(users)
      .set({ name: input.name.trim(), updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  const existing = await getUserProfile(userId);
  if (!existing) return null;

  const normalizedAllergens =
    input.allergens !== undefined
      ? Array.from(new Set(input.allergens.map(normalizeAllergen).filter(Boolean)))
      : existing.allergens;

  const nextCity = input.city !== undefined ? input.city.trim() : existing.city;
  const cityChanged = nextCity.toLowerCase() !== existing.city.toLowerCase();

  let nextLat = input.lat !== undefined ? input.lat : existing.lat;
  let nextLng = input.lng !== undefined ? input.lng : existing.lng;

  if (cityChanged && input.lat === undefined && input.lng === undefined) {
    nextLat = null;
    nextLng = null;
  }

  await db
    .insert(userPreferences)
    .values({
      userId,
      diet: input.diet ?? existing.diet,
      allergens: normalizedAllergens,
      maxBudgetPaise: input.maxBudgetPaise ?? existing.maxBudgetPaise,
      spicePreference: input.spicePreference ?? existing.spicePreference,
      deliveryAddress: input.deliveryAddress ?? existing.deliveryAddress,
      city: nextCity,
      lat: nextLat,
      lng: nextLng,
      notes: input.notes ?? existing.notes,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: {
        diet: input.diet ?? existing.diet,
        allergens: normalizedAllergens,
        maxBudgetPaise: input.maxBudgetPaise ?? existing.maxBudgetPaise,
        spicePreference: input.spicePreference ?? existing.spicePreference,
        deliveryAddress: input.deliveryAddress ?? existing.deliveryAddress,
        city: nextCity,
        lat: nextLat,
        lng: nextLng,
        notes: input.notes ?? existing.notes,
        updatedAt: new Date(),
      },
    });

  return getUserProfile(userId);
}
