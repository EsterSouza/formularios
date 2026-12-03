import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Banco SQLite só dos testes (prisma/teste.db, ignorado pelo git): o arquivo é apagado e criado de
 * novo a cada rodada, com o schema atual. Nunca toca no dev.db nem em banco de produção.
 */
export default function preparar() {
  const arquivo = path.resolve("prisma", "teste.db");
  for (const f of [arquivo, `${arquivo}-journal`, `${arquivo}-wal`, `${arquivo}-shm`]) fs.rmSync(f, { force: true });
  execSync("npx prisma db push", { env: { ...process.env, DATABASE_URL: "file:./prisma/teste.db" }, stdio: "pipe" });
}
