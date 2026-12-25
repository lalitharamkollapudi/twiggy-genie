import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { cleanEnvValue } from "@/lib/utils";
import * as schema from "./schema";

let cachedDb: NeonHttpDatabase<typeof schema> | null = null;
let cachedUrl = "";

function resolveDatabaseUrl(): string {
  const raw = cleanEnvValue(process.env.DATABASE_URL);
  if (!raw) return "";
  return cleanEnvValue(
    raw
      .replace(/^DATABASE_URL\s*=\s*/i, "")
      .replace(/^psql\s+/i, "")
      .trim(),
  );
}

export function getDb(): NeonHttpDatabase<typeof schema> {
  const url = resolveDatabaseUrl();
  if (!url) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env.local and add your Neon Postgres connection string.",
    );
  }
  if (!url.startsWith("postgres://") && !url.startsWith("postgresql://")) {
    throw new Error(
      "DATABASE_URL must start with postgresql:// or postgres:// (without wrapping quotes).",
    );
  }
  if (cachedDb && cachedUrl === url) return cachedDb;
  const sql = neon(url);
  cachedDb = drizzle(sql, { schema });
  cachedUrl = url;
  return cachedDb;
}

export function isDatabaseConfigured(): boolean {
  const url = resolveDatabaseUrl();
  return url.startsWith("postgres://") || url.startsWith("postgresql://");
}

export type Database = NeonHttpDatabase<typeof schema>;
export * from "./schema";
