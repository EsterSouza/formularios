import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/app/generated/prisma/client";

/**
 * Local: SQLite (DATABASE_URL "file:./prisma/dev.db", relativo à raiz do projeto).
 * Produção: Postgres do Supabase do PastaVISA, no schema próprio `formularios` (03/12/2026).
 * O cliente gerado tem de ser o do mesmo banco: `npm run db:generate` escolhe pelo DATABASE_URL.
 */
function criar() {
  const url = process.env.DATABASE_URL || "file:./prisma/dev.db";
  if (url.startsWith("postgres")) {
    return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }, { schema: "formularios" }) });
  }
  const arquivo = path.resolve(process.cwd(), url.replace(/^file:/, ""));
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: arquivo }) });
}

const global = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = global.prisma ?? criar();
if (process.env.NODE_ENV !== "production") global.prisma = prisma;
