import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { addItemToCart, updateCartItemQuantity } from "@/lib/services/cart";
import { addCartItemSchema, updateCartItemSchema } from "@/lib/validation";

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = addCartItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid cart item", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const result = await addItemToCart(session.userId, parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, guardrails: result.guardrails },
      { status: 422 },
    );
  }

  return NextResponse.json({ cart: result.cart, guardrails: result.guardrails });
}

export async function PATCH(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = updateCartItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid quantity update", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const cart = await updateCartItemQuantity(
    session.userId,
    parsed.data.menuItemId,
    parsed.data.quantity,
  );
  return NextResponse.json({ cart });
}
