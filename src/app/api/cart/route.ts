import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { clearCart, setCartLimits, viewCart } from "@/lib/services/cart";
import { rupeesToPaise } from "@/lib/utils";
import { updateCartLimitsSchema } from "@/lib/validation";

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const cart = await viewCart(session.userId);
  return NextResponse.json({ cart });
}

export async function PATCH(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = updateCartLimitsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid cart limits", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const cart = await setCartLimits(session.userId, {
    diet: parsed.data.diet,
    allergens: parsed.data.allergens,
    maxBudgetPaise:
      parsed.data.maxBudgetRupees === null
        ? null
        : parsed.data.maxBudgetRupees !== undefined
          ? rupeesToPaise(parsed.data.maxBudgetRupees)
          : undefined,
    spice: parsed.data.spice,
    maxEtaMinutes: parsed.data.maxEtaMinutes,
  });

  return NextResponse.json({ cart });
}

export async function DELETE(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const cart = await clearCart(session.userId);
  return NextResponse.json({ cart });
}
