import "dotenv/config";
import { defineConfig } from "prisma/config";

// Local: SQLite (prisma/schema.prisma). Com DATABASE_URL de Postgres, usa o schema do Supabase
// (`formularios`, prisma/schema.supabase.prisma).
const url = process.env["DATABASE_URL"] || "file:./prisma/dev.db";

export default defineConfig({
  schema: url.startsWith("postgres") ? "prisma/schema.supabase.prisma" : "prisma/schema.prisma",
  datasource: { url },
});
