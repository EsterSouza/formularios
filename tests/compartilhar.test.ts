/** Prévia dos links públicos no WhatsApp e no e-mail (05/12/2026). */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isPublicPath } from "@/lib/auth/authorization";
import { CATALOGO } from "@/lib/catalogo";
import { previa, type Previa } from "@/lib/compartilhar";

const TODAS: Previa[] = ["geral", "pasta", "pasta-alimentacao", "vistoria", "consultoria-360", "vistoria-alimentacao", "farmacia", "diagnostico", "diagnostico-alimentacao"];

describe("prévia dos links", () => {
  it("cada prévia tem a imagem 1200x630 em public/compartilhar, aberta sem login", () => {
    for (const q of TODAS) {
      const img = previa(q).openGraph?.images as { url: string; width: number; height: number }[];
      expect(img[0]).toMatchObject({ width: 1200, height: 630 });
      expect(fs.existsSync(path.join("public", img[0].url))).toBe(true);
      expect(isPublicPath(img[0].url)).toBe(true);
    }
    expect(isPublicPath("/compartilharx")).toBe(false);
  });

  it("todo link fixo do catálogo tem a sua prévia", () => {
    const trechos = CATALOGO.flatMap((i) => i.links.map((l) => l.caminho.split("/").pop() as Previa));
    for (const t of trechos) expect(TODAS).toContain(t);
  });

  it("o texto da prévia é curto e sem travessão", () => {
    for (const q of TODAS) {
      const m = previa(q);
      expect(String(m.description).length).toBeLessThanOrEqual(110);
      expect(`${m.title}${m.description}`).not.toMatch(/[—–]/);
    }
  });
});
