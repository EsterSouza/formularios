import { describe, expect, it } from "vitest";
import { definicaoSchema } from "@/lib/definicao";
import { bloqueios, calcularPendencias, cnpjValido, cpfValido, limparDados, paraQuemResponde } from "@/lib/regras";
import satisfacao from "@/modelos/satisfacao-pasta.json";

const def = definicaoSchema.parse(satisfacao);
const completo = { nome: "Cliente", cnpj: "11.222.333/0001-81", nps: 10, prazo: 5, clareza: 4, vistoriou: "Ainda não", usar: "Não" };
const travas = (dados: Record<string, unknown>) => bloqueios(calcularPendencias(def, limparDados(def, dados))).map((p) => p.texto);

describe("definição do formulário", () => {
  it("o modelo de exemplo é válido", () => {
    expect(def.etapas).toHaveLength(4);
  });

  it("recusa campo repetido e condição que aponta para campo que não existe", () => {
    const etapa = (campos: unknown[]) => ({ titulo: "x", etapas: [{ id: "e", nome: "E", titulo: "E", campos }] });
    expect(definicaoSchema.safeParse(etapa([{ id: "a", tipo: "texto", rotulo: "A" }, { id: "a", tipo: "texto", rotulo: "B" }])).success).toBe(false);
    expect(definicaoSchema.safeParse(etapa([{ id: "a", tipo: "texto", rotulo: "A", mostrarSe: { campo: "zz", preenchido: true } }])).success).toBe(false);
    expect(definicaoSchema.safeParse(etapa([{ id: "a", tipo: "escolha", rotulo: "A" }])).success).toBe(false);
  });
});

describe("pendências", () => {
  it("resposta completa não trava", () => {
    expect(travas(completo)).toEqual([]);
  });

  it("campo obrigatório vazio trava, com a etapa para ir direto", () => {
    const p = calcularPendencias(def, limparDados(def, { ...completo, prazo: undefined }));
    expect(p.find((x) => x.campo === "prazo")).toMatchObject({ texto: "Falta responder: prazo de entrega.", bloqueia: true, etapa: 1 });
  });

  it("campo escondido pela condição não conta", () => {
    expect(travas({ ...completo, nps: 10 })).not.toContain("Falta responder: o que podemos melhorar.");
    expect(travas({ ...completo, nps: 6 })).toContain("Falta responder: o que podemos melhorar.");
    expect(travas({ ...completo, vistoriou: "Sim" })).toContain("Falta responder: qual foi o resultado.");
  });

  it("\"Outro\" pede o texto", () => {
    expect(travas({ ...completo, vistoriou: "Sim", resultado: "Outro" })).toContain("Falta escrever qual é: qual foi o resultado.");
    expect(travas({ ...completo, vistoriou: "Sim", resultado: "Outro", _outro: { resultado: "Ainda sem laudo" } })).toEqual([]);
  });

  it("CNPJ inválido trava; \"Não tenho essa informação\" libera com aviso só para a equipe", () => {
    expect(travas({ ...completo, cnpj: "11.111.111/1111-12" })).toEqual(["CNPJ do seu negócio: Este CNPJ não existe. Confira os números."]);
    const p = calcularPendencias(def, limparDados(def, { ...completo, cnpj: "", _naoSei: ["cnpj"] }));
    expect(bloqueios(p)).toEqual([]);
    expect(p.find((x) => x.interno)?.texto).toBe("Não informado pela pessoa: CNPJ do seu negócio.");
    expect(paraQuemResponde(p)).toEqual([]);
  });

  it("limpa o que a definição não conhece e o que tem tipo errado", () => {
    const d = limparDados(def, { nome: "A", invasor: "x", nps: "9", vistoriou: "Talvez", _naoSei: ["cnpj", "zz"] });
    expect(d).toEqual({ nome: "A", nps: 9, _naoSei: ["cnpj"] });
  });
});

describe("documentos", () => {
  it("confere CNPJ e CPF", () => {
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.111.111/1111-11")).toBe(false);
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
  });
});
