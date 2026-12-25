import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { cleanEnvValue } from "@/lib/utils";

export const dynamic = "force-dynamic";

function classifyDbError(err: unknown): string {
  const e = err as {
    name?: string;
    code?: string;
    message?: string;
    cause?: {
      name?: string;
      code?: string;
      message?: string;
      sourceError?: { code?: string; message?: string };
      cause?: { code?: string; message?: string };
    };
  };
  const deepCode = e?.cause?.sourceError?.code ?? e?.cause?.cause?.code ?? e?.cause?.code ?? e?.code;
  if (deepCode) return `code:${deepCode}`;
  const deepMsg = `${e?.cause?.sourceError?.message ?? ""} ${e?.cause?.cause?.message ?? ""} ${e?.cause?.message ?? ""} ${e?.message ?? ""}`.toLowerCase();
  if (deepMsg.includes("enotfound") || deepMsg.includes("getaddrinfo")) return "dns_error";
  if (deepMsg.includes("econnrefused")) return "conn_refused";
  if (deepMsg.includes("certificate") || deepMsg.includes("ssl") || deepMsg.includes("tls")) return "tls_error";
  if (deepMsg.includes("password authentication")) return "auth_failed";
  if (deepMsg.includes("invalid url") || deepMsg.includes("must start with")) return "invalid_url";
  if (deepMsg.includes("does not exist")) return "missing_table";
  if (deepMsg.includes("timeout")) return "timeout";
  if (deepMsg.includes("fetch failed")) return "fetch_failed";
  return e?.cause?.name || e?.name || "db_error";
}

function safeDbHostInfo(): {
  present: boolean;
  protocol: string;
  hasQuotes: boolean;
  hasSpace: boolean;
  length: number;
  hostEndsWithNeon: boolean;
  parsesAsUrl: boolean;
} {
  const raw = process.env.DATABASE_URL ?? "";
  const cleaned = cleanEnvValue(raw);
  const protocol = cleaned.split("://")[0] || "none";
  let parsesAsUrl = false;
  let hostEndsWithNeon = false;
  try {
    const parsed = new URL(cleaned.replace(/^postgresql:\/\//i, "https://").replace(/^postgres:\/\//i, "https://"));
    parsesAsUrl = Boolean(parsed.hostname);
    hostEndsWithNeon = parsed.hostname.endsWith(".neon.tech");
  } catch {
    parsesAsUrl = false;
  }
  return {
    present: Boolean(cleaned),
    protocol: protocol === "postgres" || protocol === "postgresql" ? protocol : "other",
    hasQuotes: raw.includes('"') || raw.includes("'"),
    hasSpace: raw !== raw.trim(),
    length: cleaned.length,
    hostEndsWithNeon,
    parsesAsUrl,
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
        authSecretLen,
        googleKeyConfigured: googleConfigured,
        groqKeyConfigured: groqConfigured,
      },
    },
    { status: ok ? 200 : 503 },
  );
}
