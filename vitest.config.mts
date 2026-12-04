import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, ".") } },
  test: {
    environment: "node",
    // Os arquivos de teste dividem o mesmo SQLite (prisma/teste.db): um de cada vez.
    fileParallelism: false,
    globalSetup: ["tests/preparar-banco.ts"],
    env: { DATABASE_URL: "file:./prisma/teste.db" },
  },
});
