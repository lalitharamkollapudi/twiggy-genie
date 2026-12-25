import { NextResponse } from "next/server";
import { z } from "zod";
import { revokeUserApiToken } from "@/lib/auth/api-token";
import { getSessionFromRequest } from "@/lib/auth/session";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid token ID format." }, { status: 400 });
  }
  const revoked = await revokeUserApiToken(session.userId, id);
  if (!revoked) {
    return NextResponse.json({ error: "Token not found or already revoked." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
