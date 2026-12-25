import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { isDatabaseConfigured } from "@/lib/db";
import { getUserProfile } from "@/lib/services/profile";
import { searchRestaurants } from "@/lib/services/search";
import { DIET_TYPES, rupeesToPaise, type DietType } from "@/lib/utils";

export async function GET(req: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database is not configured yet. Add DATABASE_URL to .env.local.", restaurants: [] },
      { status: 503 },
    );
  }

  const url = new URL(req.url);
  const query = url.searchParams.get("q") ?? undefined;
  const city = url.searchParams.get("city") ?? undefined;
  const cuisine = url.searchParams.get("cuisine") ?? undefined;
  const area = url.searchParams.get("area") ?? undefined;
  const vegParam = url.searchParams.get("veg");
  const veg = vegParam === "true" || vegParam === "1" ? true : undefined;

  const maxPriceParam =
    url.searchParams.get("maxPriceRupees") ?? url.searchParams.get("price");
  const minRatingParam =
    url.searchParams.get("minRating") ?? url.searchParams.get("rating");
  const maxEtaParam =
    url.searchParams.get("maxEtaMinutes") ?? url.searchParams.get("maxEta");
  const spiceParam = url.searchParams.get("spice");
  const excludedAllergensParam =
    url.searchParams.get("excludedAllergens") ?? url.searchParams.get("allergens");
  const dietParam = url.searchParams.get("diet");
  const onlySafe = url.searchParams.get("onlySafe") === "true";

  const maxPricePaise =
    maxPriceParam && !Number.isNaN(Number(maxPriceParam))
      ? rupeesToPaise(Number(maxPriceParam))
      : undefined;
  const minRating =
    minRatingParam && !Number.isNaN(Number(minRatingParam))
      ? Number(minRatingParam)
      : undefined;
  const maxEtaMinutes =
    maxEtaParam && !Number.isNaN(Number(maxEtaParam))
      ? Number(maxEtaParam)
      : undefined;
  const spice =
    spiceParam === "mild" || spiceParam === "medium" || spiceParam === "spicy"
      ? spiceParam
      : undefined;
  const excludedAllergens = excludedAllergensParam
    ? excludedAllergensParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;

  const normalizedDiet = dietParam === "nonveg" ? "non-veg" : dietParam;
  const diet =
    normalizedDiet && (DIET_TYPES as readonly string[]).includes(normalizedDiet)
      ? (normalizedDiet as DietType)
      : undefined;

  const session = await getSessionFromRequest(req);
  const profile = session ? await getUserProfile(session.userId) : null;

  try {
    const restaurants = await searchRestaurants(
      {
        query,
        city,
        cuisine,
        area,
        veg,
        maxPricePaise,
        minRating,
        maxEtaMinutes,
        spice,
        excludedAllergens,
        diet,
        onlySafe,
      },
      profile
        ? {
            diet: profile.diet,
            allergens: profile.allergens,
            maxBudgetPaise: profile.maxBudgetPaise,
          }
        : undefined,
    );

    return NextResponse.json({ restaurants });
  } catch (err) {
    console.error("Restaurants search error:", err);
    return NextResponse.json(
      { error: "Unable to load restaurants right now.", restaurants: [] },
      { status: 500 },
    );
  }
}
