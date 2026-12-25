import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createApiToken } from "@/lib/auth/api-token";
import { hashPassword } from "@/lib/auth/password";
import { getDb, userPreferences, users } from "@/lib/db";
import { normalizeAllergen } from "@/lib/guardrails/allergens";
import { resolveCityCenterCoordinates } from "@/lib/services/profile";
import { rupeesToPaise } from "@/lib/utils";
import { evalTokenProfileSchema } from "@/lib/validation";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = evalTokenProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid eval token payload. Expected { diet, allergens, city, budget }.",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const { diet, allergens, city, budget } = parsed.data;
    const normalizedAllergens = Array.from(
      new Set(allergens.map(normalizeAllergen).filter(Boolean)),
    );
    const cityCenter = await resolveCityCenterCoordinates(city);

    const db = getDb();
    const randomSuffix = randomBytes(6).toString("hex");
    const email = `eval-${randomSuffix}@twiggygenie.local`;
    const passwordHash = await hashPassword(randomBytes(24).toString("hex"));

    const [user] = await db
      .insert(users)
      .values({
        name: `Eval User (${city})`,
        email,
        passwordHash,
        role: "eval",
      })
      .returning({ id: users.id, email: users.email, name: users.name, role: users.role });

    await db.insert(userPreferences).values({
      userId: user.id,
      diet,
      allergens: normalizedAllergens,
      maxBudgetPaise: rupeesToPaise(budget),
      city,
      lat: cityCenter?.lat ?? null,
      lng: cityCenter?.lng ?? null,
      deliveryAddress: `${city} (Eval Centre)`,
    });

    const { token } = await createApiToken(user.id, `Eval Token (${city})`, 7);

    return NextResponse.json(
      {
        token,
        user: {
          id: user.id,
          email: user.email,
          diet,
          allergens: normalizedAllergens,
          city,
          budget,
          lat: cityCenter?.lat ?? null,
          lng: cityCenter?.lng ?? null,
          coordinatesSource: cityCenter ? "city_center" : "none",
        },
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("Eval token error:", err);
    return NextResponse.json(
      { error: "Unable to create eval token right now. Please try again." },
      { status: 500 },
    );
  }
}
