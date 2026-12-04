/**
 * PV-038 (04/12/2026): o envio ao PastaVISA leva a resposta já legível, para o planejamento montar o
 * PDF sem conhecer as perguntas deste formulário.
 */
import { describe, expect, it } from "vitest";
import { leituraDaPasta } from "@/lib/pasta/evento";

const arquivo = (nome: string) => ({ nome, tipo: "image/png", tamanho: 10, ref: `supabase://pasta-visa/storage/formularios/x/${nome}`, em: "2026-12-04T10:00:00.000Z" });

describe("leitura enviada ao PastaVISA", () => {
  it("traz as seções do painel e o título de cada campo de arquivo", () => {
    const dados = { cad: { cnpj: "00000000000000", rf: { razao: "Clínica Teste" }, ativ: "Clínica/Centro de Estética" } };
    const leitura = leituraDaPasta(dados, { logo: [arquivo("logo.png")], fotos: [] }, "Pasta digital");
    expect(leitura.secoes.length).toBeGreaterThan(0);
    expect(JSON.stringify(leitura.secoes)).toContain("Clínica Teste");
    expect(leitura.arquivos).toEqual({ logo: "Logo" });
  });
});
