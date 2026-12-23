import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { clearCart, getCart } from "@/lib/services/cart";

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const cart = await getCart(session.userId);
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
