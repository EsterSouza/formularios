import fs from "node:fs";
import { describe, expect, it } from "vitest";

/** Os dois schemas (SQLite local e Postgres do Supabase) têm de ter os mesmos modelos e campos. */
describe("schema do Supabase", () => {
  const modelos = (arquivo: string) =>
    fs
      .readFileSync(arquivo, "utf8")
      .replace(/\r/g, "")
      .split(/^model /m)
      .slice(1)
      .map((bloco) => bloco.slice(0, bloco.indexOf("\n}")).split("\n").filter((l) => !/@@schema|^\s*$/.test(l)).join("\n"));

  it("é o mesmo de prisma/schema.prisma, no schema `formularios`", () => {
    expect(modelos("prisma/schema.supabase.prisma")).toEqual(modelos("prisma/schema.prisma"));
    const supabase = fs.readFileSync("prisma/schema.supabase.prisma", "utf8");
    expect(supabase).toContain('schemas  = ["formularios"]');
    expect((supabase.match(/^model /gm) ?? []).length).toBe((supabase.match(/@@schema\("formularios"\)/g) ?? []).length);
  });
});
