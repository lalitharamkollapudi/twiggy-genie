import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { prepareCheckoutQuote } from "@/lib/services/checkout";
import { checkoutPreviewSchema } from "@/lib/validation";

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = checkoutPreviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid checkout preview input", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const quote = await prepareCheckoutQuote(session.userId, parsed.data);
  if (!quote.ok) {
    return NextResponse.json(
      { error: quote.error, guardrails: quote.guardrails, cart: quote.cart },
      { status: 422 },
    );
  }

  return NextResponse.json({ quote });
}
