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
// Em dev, depois de `prisma generate` a classe nova chega pelo recarregamento: o cliente antigo
// guardado não conhece as colunas novas e é trocado sem reiniciar o servidor.
export const prisma = global.prisma instanceof PrismaClient ? global.prisma : criar();
if (process.env.NODE_ENV !== "production") global.prisma = prisma;
