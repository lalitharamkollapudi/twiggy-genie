import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { getUserProfile } from "@/lib/services/profile";
import { getMenu } from "@/lib/services/search";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const session = await getSessionFromRequest(req);
  const profile = session ? await getUserProfile(session.userId) : null;

  const restaurant = await getMenu(
    id,
    profile
      ? {
          diet: profile.diet,
          allergens: profile.allergens,
          maxBudgetPaise: profile.maxBudgetPaise,
        }
      : undefined,
  );

  if (!restaurant) {
    return NextResponse.json({ error: "Restaurant not found." }, { status: 404 });
  }

  return NextResponse.json({ restaurant, menu: restaurant.matchingItems });
}
