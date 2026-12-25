import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { placeConfirmedOrder } from "@/lib/services/checkout";
import { listUserOrders } from "@/lib/services/orders";
import { placeOrderSchema } from "@/lib/validation";

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const orders = await listUserOrders(session.userId);
  return NextResponse.json({ orders });
}

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = placeOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Explicit confirmation and a valid confirmationToken are required.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const result = await placeConfirmedOrder(session.userId, parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 422 });
  }

  return NextResponse.json({ order: result.order }, { status: 201 });
}
