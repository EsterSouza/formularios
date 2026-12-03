import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/app/generated/prisma/client";

/** Local: SQLite em prisma/dev.db. Produção em Postgres entra na fase de publicação (docs/PLANO.md). */
function criar() {
  const adapter = new PrismaBetterSqlite3({ url: path.join(process.cwd(), "prisma", "dev.db") });
  return new PrismaClient({ adapter });
}

const global = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = global.prisma ?? criar();
if (process.env.NODE_ENV !== "production") global.prisma = prisma;
