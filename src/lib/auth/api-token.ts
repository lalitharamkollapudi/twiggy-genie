import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { apiTokens, getDb, users } from "@/lib/db";
import type { SessionPayload } from "./session";

export function hashApiToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateRawApiToken(): string {
  return `tg_${randomBytes(32).toString("base64url")}`;
}

export interface ApiTokenRecord {
  id: string;
  name: string;
  tokenPrefix: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreatedApiTokenResult {
  token: string;
  record: ApiTokenRecord;
}

function toRecord(row: typeof apiTokens.$inferSelect): ApiTokenRecord {
  return {
    id: row.id,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createApiToken(
  userId: string,
  name = "MCP Token",
  expiresInDays?: number,
): Promise<CreatedApiTokenResult> {
  const db = getDb();
  const rawToken = generateRawApiToken();
  const tokenHash = hashApiToken(rawToken);
  const tokenPrefix = `${rawToken.slice(0, 10)}...`;
  const expiresAt =
    expiresInDays && expiresInDays > 0
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
      : null;

  const [row] = await db
    .insert(apiTokens)
    .values({
      userId,
      name: name.trim() || "MCP Token",
      tokenHash,
      tokenPrefix,
      expiresAt,
    })
    .returning();

  return {
    token: rawToken,
    record: toRecord(row),
  };
}

export async function listUserApiTokens(userId: string): Promise<ApiTokenRecord[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt));
  return rows.map(toRecord);
}

export async function revokeUserApiToken(userId: string, tokenId: string): Promise<boolean> {
  const db = getDb();
  const [updated] = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(apiTokens.id, tokenId),
        eq(apiTokens.userId, userId),
        isNull(apiTokens.revokedAt),
      ),
    )
    .returning({ id: apiTokens.id });
  return Boolean(updated);
}

export async function verifyApiToken(rawToken: string): Promise<SessionPayload | null> {
  if (!rawToken || !rawToken.startsWith("tg_")) return null;
  try {
    const db = getDb();
    const tokenHash = hashApiToken(rawToken);
    const [row] = await db
      .select({
        tokenId: apiTokens.id,
        revokedAt: apiTokens.revokedAt,
        expiresAt: apiTokens.expiresAt,
        userId: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
      })
      .from(apiTokens)
      .innerJoin(users, eq(apiTokens.userId, users.id))
      .where(eq(apiTokens.tokenHash, tokenHash))
      .limit(1);

    if (!row) return null;
    if (row.revokedAt) return null;
    if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return null;

    await db
      .update(apiTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiTokens.id, row.tokenId))
      .catch(() => undefined);

    return {
      userId: row.userId,
      email: row.email,
      name: row.name,
      role: row.role === "eval" ? "eval" : "user",
    };
  } catch {
    return null;
  }
}
