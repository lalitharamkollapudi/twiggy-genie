import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { hashPassword } from "@/lib/auth/password";
import { setSessionCookie } from "@/lib/auth/session";
import { getDb, userPreferences, users } from "@/lib/db";
import { normalizeAllergen } from "@/lib/guardrails/allergens";
import { rupeesToPaise } from "@/lib/utils";
import { signupSchema } from "@/lib/validation";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid signup data", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const db = getDb();
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.data.email))
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const [created] = await db
      .insert(users)
      .values({
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        role: "user",
      })
      .returning({ id: users.id, name: users.name, email: users.email, role: users.role });

    await db.insert(userPreferences).values({
      userId: created.id,
      diet: parsed.data.diet,
      allergens: Array.from(new Set(parsed.data.allergens.map(normalizeAllergen))),
      maxBudgetPaise: rupeesToPaise(parsed.data.maxBudgetRupees),
      deliveryAddress: parsed.data.deliveryAddress,
      city: parsed.data.city,
      lat: parsed.data.lat ?? null,
      lng: parsed.data.lng ?? null,
    });

    await setSessionCookie({
      userId: created.id,
      email: created.email,
      name: created.name,
      role: created.role,
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    console.error("Signup error:", err);
    const msg = err instanceof Error ? err.message : "";
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;

    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    if (pgCode === "42P01" || msg.includes("does not exist")) {
      return NextResponse.json(
        { error: "Database setup is incomplete. Please contact support or run database setup." },
        { status: 503 },
      );
    }

    return NextResponse.json(
      { error: "Unable to create your account right now. Please try again." },
      { status: 500 },
    );
  }
}
