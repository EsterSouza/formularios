/**
 * Representante legal nos diagnósticos da vistoria e da Consultoria 360º (07/12/2026): o contrato
 * precisa do nome completo e do CPF ou do RG, então o envio trava sem eles.
 */
import { describe, expect, it } from "vitest";
import { definicaoSchema } from "@/lib/definicao";
import { calcularPendencias } from "@/lib/regras";
import diagnosticoInicial from "@/modelos/diagnostico-inicial.json";
import diagnosticoAlimentacao from "@/modelos/diagnostico-alimentacao.json";

const MODELOS = { inicial: definicaoSchema.parse(diagnosticoInicial), alimentacao: definicaoSchema.parse(diagnosticoAlimentacao) };
const FALTA_DOC = "Falta responder: CPF ou RG do representante legal.";

const travas = (def: (typeof MODELOS)["inicial"], dados: Record<string, string>) =>
  calcularPendencias(def, dados).filter((p) => p.bloqueia).map((p) => p.texto);

describe.each(Object.entries(MODELOS))("representante legal no diagnóstico %s", (_nome, def) => {
  it("sem nome e sem documento: trava pelos dois", () => {
    const t = travas(def, {});
    expect(t).toContain("Falta responder: nome completo do representante legal.");
    expect(t).toContain(FALTA_DOC);
  });

  it("só o RG basta", () => {
    expect(travas(def, { repNome: "Maria da Silva", repRg: "12.345.678-9 DETRAN RJ" })).not.toContain(FALTA_DOC);
  });

  it("só o CPF basta, e ele precisa existir", () => {
    expect(travas(def, { repNome: "Maria da Silva", repCpf: "529.982.247-25" })).not.toContain(FALTA_DOC);
    expect(travas(def, { repNome: "Maria da Silva", repCpf: "111.111.111-11" }).join(" ")).toMatch(/CPF não existe/);
  });
});

describe("alternativa do campo", () => {
  it("recusa alternativa que aponta para campo que não existe", () => {
    const def = {
      titulo: "T",
      etapas: [{ id: "a", nome: "A", titulo: "A", campos: [{ id: "x", tipo: "texto", rotulo: "X", obrigatorio: true, ou: { campo: "y", falta: "F" } }] }],
    };
    expect(definicaoSchema.safeParse(def).success).toBe(false);
  });
});
