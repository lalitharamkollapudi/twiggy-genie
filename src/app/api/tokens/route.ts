import { NextResponse } from "next/server";
import { createApiToken, listUserApiTokens } from "@/lib/auth/api-token";
import { getSessionFromRequest } from "@/lib/auth/session";
import { createApiTokenSchema } from "@/lib/validation";

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tokens = await listUserApiTokens(session.userId);
  return NextResponse.json({ tokens });
}

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = createApiTokenSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid token name", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const created = await createApiToken(session.userId, parsed.data.name);
  return NextResponse.json(
    {
      token: created.token,
      record: created.record,
    },
    { status: 201 },
  );
}
