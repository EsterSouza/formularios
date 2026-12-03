import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, ".") } },
  test: {
    environment: "node",
    globalSetup: ["tests/preparar-banco.ts"],
    env: { DATABASE_URL: "file:./prisma/teste.db" },
  },
});
