import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import { issueEvalBearerToken } from "@/lib/auth/token";
import { getDb, userPreferences, users } from "@/lib/db";
import { cleanEnvValue } from "@/lib/utils";
import { evalTokenSchema } from "@/lib/validation";

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const configuredSecret = cleanEnvValue(process.env.EVAL_TOKEN_SECRET);
  if (!configuredSecret) {
    return NextResponse.json(
      { error: "EVAL_TOKEN_SECRET is not configured on this server." },
      { status: 503 },
    );
  }

  const body = await req.json();
  const parsed = evalTokenSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (!secretsMatch(parsed.data.secret, configuredSecret)) {
    return NextResponse.json({ error: "Invalid eval secret." }, { status: 401 });
  }

  const email = parsed.data.email ?? "eval-runner@twiggygenie.local";
  const db = getDb();
  let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (!user) {
    const passwordHash = await hashPassword(`eval-${Date.now()}-${Math.random()}`);
    [user] = await db
      .insert(users)
      .values({
        name: "Eval Runner",
        email,
        passwordHash,
        role: "eval",
      })
      .returning();

    await db.insert(userPreferences).values({
      userId: user.id,
      diet: "veg",
      allergens: ["peanuts"],
      maxBudgetPaise: 50000,
      deliveryAddress: "12 MG Road, Indiranagar, Bengaluru",
    });
  }

  const token = await issueEvalBearerToken({
    id: user.id,
    email: user.email,
    name: user.name,
  });

  return NextResponse.json({
    token,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
}
