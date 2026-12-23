import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { isDatabaseConfigured } from "@/lib/db";
import { getUserProfile } from "@/lib/services/profile";
import { searchRestaurantsAndMenu } from "@/lib/services/search";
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
  const cuisine = url.searchParams.get("cuisine") ?? undefined;
  const area = url.searchParams.get("area") ?? undefined;
  const maxPriceParam = url.searchParams.get("maxPriceRupees");
  const dietParam = url.searchParams.get("diet");
  const onlySafe = url.searchParams.get("onlySafe") === "true";

  const maxPricePaise =
    maxPriceParam && !Number.isNaN(Number(maxPriceParam))
      ? rupeesToPaise(Number(maxPriceParam))
      : undefined;

  const diet =
    dietParam && (DIET_TYPES as readonly string[]).includes(dietParam)
      ? (dietParam as DietType)
      : undefined;

  const session = await getSessionFromRequest(req);
  const profile = session ? await getUserProfile(session.userId) : null;

  const restaurants = await searchRestaurantsAndMenu(
    { query, cuisine, area, maxPricePaise, diet, onlySafe },
    profile
      ? {
          diet: profile.diet,
          allergens: profile.allergens,
          maxBudgetPaise: profile.maxBudgetPaise,
        }
      : undefined,
  );

  return NextResponse.json({ restaurants });
}
