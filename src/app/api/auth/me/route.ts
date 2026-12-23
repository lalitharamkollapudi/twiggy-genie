import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { isDatabaseConfigured } from "@/lib/db";
import { getUserProfile } from "@/lib/services/profile";

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ user: null, profile: null });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ user: session, profile: null });
  }

  const profile = await getUserProfile(session.userId);
  return NextResponse.json({ user: session, profile });
}
