import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { getUserProfile, updateUserProfile } from "@/lib/services/profile";
import { rupeesToPaise } from "@/lib/utils";
import { updateProfileSchema } from "@/lib/validation";

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const profile = await getUserProfile(session.userId);
  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }
  return NextResponse.json({ profile });
}

export async function PUT(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile update", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const updated = await updateUserProfile(session.userId, {
    name: parsed.data.name,
    diet: parsed.data.diet,
    allergens: parsed.data.allergens,
    maxBudgetPaise:
      parsed.data.maxBudgetRupees !== undefined
        ? rupeesToPaise(parsed.data.maxBudgetRupees)
        : undefined,
    spicePreference: parsed.data.spicePreference,
    deliveryAddress: parsed.data.deliveryAddress,
    city: parsed.data.city,
    lat: parsed.data.lat,
    lng: parsed.data.lng,
    notes: parsed.data.notes,
  });

  return NextResponse.json({ profile: updated });
}
