import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { cleanEnvValue } from "@/lib/utils";

export const dynamic = "force-dynamic";

function classifyDbError(err: unknown): string {
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = e?.code ?? e?.cause?.code;
  if (code) return `pg_code:${code}`;
  const msg = `${e?.message ?? ""} ${e?.cause?.message ?? ""}`.toLowerCase();
  if (msg.includes("enotfound") || msg.includes("getaddrinfo")) return "dns_error";
  if (msg.includes("fetch failed")) return "fetch_failed";
  if (msg.includes("password authentication")) return "auth_failed";
  if (msg.includes("invalid url") || msg.includes("must start with")) return "invalid_url";
  if (msg.includes("does not exist")) return "missing_table";
  if (msg.includes("timeout")) return "timeout";
  return "db_error";
}

function safeDbHostInfo(): { present: boolean; protocol: string; hasQuotes: boolean; hasSpace: boolean } {
  const raw = process.env.DATABASE_URL ?? "";
  const cleaned = cleanEnvValue(raw);
  const protocol = cleaned.split("://")[0] || "none";
  return {
    present: Boolean(cleaned),
    protocol: protocol === "postgres" || protocol === "postgresql" ? protocol : "other",
    hasQuotes: raw.includes('"') || raw.includes("'"),
    hasSpace: raw !== raw.trim(),
  };
}

export async function GET() {
  const dbConfigured = isDatabaseConfigured();
  const dbMeta = safeDbHostInfo();
  const authSecretLen = cleanEnvValue(process.env.AUTH_SECRET).length;
  const googleConfigured = Boolean(cleanEnvValue(process.env.GOOGLE_GENERATIVE_AI_API_KEY));
  const groqConfigured = Boolean(cleanEnvValue(process.env.GROQ_API_KEY));

  let dbReachable = false;
  let dbIssue: string | null = null;
  let restaurantCount: number | null = null;

  if (!dbConfigured) {
    dbIssue = "not_configured";
  } else {
    try {
      const db = getDb();
      const result = await db.execute(sql`SELECT count(*)::int AS count FROM restaurants`);
      const firstRow = (result as unknown as { rows?: Array<{ count?: number }> })?.rows?.[0];
      restaurantCount = typeof firstRow?.count === "number" ? firstRow.count : null;
      dbReachable = true;
    } catch (err) {
      console.error("Health check DB error:", err);
      dbIssue = classifyDbError(err);
    }
  }

  const ok = dbReachable && authSecretLen >= 16;

  return NextResponse.json(
    {
      ok,
      runtime: process.version,
      region: process.env.VERCEL_REGION ?? "local",
      db: {
        configured: dbConfigured,
        reachable: dbReachable,
        issue: dbIssue,
        restaurantCount,
        meta: dbMeta,
      },
      env: {
        authSecretOk: authSecretLen >= 16,
        googleKeyConfigured: googleConfigured,
        groqKeyConfigured: groqConfigured,
      },
    },
    { status: ok ? 200 : 503 },
  );
}
