import { eq } from "drizzle-orm";
import { getDb, userPreferences, users } from "@/lib/db";
import { normalizeAllergen } from "@/lib/guardrails/allergens";
import type { DietType } from "@/lib/utils";

export interface UserProfileView {
  userId: string;
  name: string;
  email: string;
  diet: DietType;
  allergens: string[];
  maxBudgetPaise: number;
  spicePreference: "mild" | "medium" | "spicy";
  deliveryAddress: string;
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

  if (!prefs) {
    const [created] = await db
      .insert(userPreferences)
      .values({ userId })
      .onConflictDoNothing()
      .returning();
    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      diet: created?.diet ?? "veg",
      allergens: created?.allergens ?? [],
      maxBudgetPaise: created?.maxBudgetPaise ?? 60000,
      spicePreference: created?.spicePreference ?? "medium",
      deliveryAddress: created?.deliveryAddress ?? "",
      notes: created?.notes ?? "",
    };
  }

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    diet: prefs.diet,
    allergens: prefs.allergens,
    maxBudgetPaise: prefs.maxBudgetPaise,
    spicePreference: prefs.spicePreference,
    deliveryAddress: prefs.deliveryAddress,
    notes: prefs.notes,
  };
}

export interface UpdateProfileInput {
  name?: string;
  diet?: DietType;
  allergens?: string[];
  maxBudgetPaise?: number;
  spicePreference?: "mild" | "medium" | "spicy";
  deliveryAddress?: string;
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

  await db
    .insert(userPreferences)
    .values({
      userId,
      diet: input.diet ?? existing.diet,
      allergens: normalizedAllergens,
      maxBudgetPaise: input.maxBudgetPaise ?? existing.maxBudgetPaise,
      spicePreference: input.spicePreference ?? existing.spicePreference,
      deliveryAddress: input.deliveryAddress ?? existing.deliveryAddress,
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
        notes: input.notes ?? existing.notes,
        updatedAt: new Date(),
      },
    });

  return getUserProfile(userId);
}
