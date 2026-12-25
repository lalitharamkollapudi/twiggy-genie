import { NextResponse } from "next/server";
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
  const revoked = await revokeUserApiToken(session.userId, id);
  if (!revoked) {
    return NextResponse.json({ error: "Token not found or already revoked." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
