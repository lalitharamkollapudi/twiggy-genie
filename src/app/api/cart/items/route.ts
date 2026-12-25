import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { addItemToCart, removeFromCart, updateCartItemQuantity } from "@/lib/services/cart";
import { addCartItemSchema, updateCartItemSchema } from "@/lib/validation";
import { z } from "zod";

const deleteItemSchema = z.object({
  menuItemId: z.string().uuid("menuItemId must be a valid UUID"),
});

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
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

  const body = await req.json().catch(() => null);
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

export async function DELETE(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const queryId = url.searchParams.get("menuItemId");
  const body = queryId ? { menuItemId: queryId } : await req.json().catch(() => ({}));
  const parsed = deleteItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "menuItemId (UUID) is required", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const cart = await removeFromCart(session.userId, parsed.data.menuItemId);
  return NextResponse.json({ cart });
}
