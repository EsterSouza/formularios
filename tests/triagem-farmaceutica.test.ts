/** Triagem farmacêutica e hospital no diagnóstico inicial (22/12/2026, pedido da Ester). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import farmaceutica from "@/modelos/triagem-farmaceutica.json";
import diagnostico from "@/modelos/diagnostico-inicial.json";
import { POST as comecar } from "@/app/api/triagem/[link]/route";
import { GET as abrir } from "@/app/api/f/[token]/route";
import { isPublicPath } from "@/lib/auth/authorization";
import { definicaoSchema, type Dados } from "@/lib/definicao";
import { prisma } from "@/lib/prisma";
import { calcularPendencias } from "@/lib/regras";

const def = definicaoSchema.parse(farmaceutica);
const inicial = definicaoSchema.parse(diagnostico);
const faltam = (d: Dados, qual = def) => calcularPendencias(qual, d).filter((p) => p.bloqueia).map((p) => p.campo);

const COMPLETA: Dados = {
  nome: "Dona da Farmácia",
  email: "dona@farmacia.test",
  telefone: "(21) 99999-9999",
  municipio: "Niterói, RJ",
  responsavelLegal: "Maria da Silva",
  atividades: ["Serviços farmacêuticos em farmácias e drogarias"],
  classes: ["Medicamentos"],
  licenca: "Não possui licença, requer licença inicial",
  afe: "Não possui AFE, requer AFE inicial",
  ae: "Não se aplica",
  boasPraticas: "Não se aplica",
  servicos: ["Peticionamento de AFE junto à ANVISA"],
  informacoes: "Vou abrir uma drogaria.",
  _naoSei: ["cnpj", "razao", "endereco", "crf"],
};

describe("triagem farmacêutica", () => {
  beforeEach(async () => {
    vi.stubEnv("FORMULARIOS_SEGREDO", "segredo-so-dos-testes");
    await prisma.resposta.deleteMany();
    await prisma.convite.deleteMany();
  });

  it("quem ainda vai abrir consegue enviar sem CNPJ nem responsável técnico", () => {
    expect(faltam(COMPLETA)).toEqual([]);
  });

  it("linha de produção só para a indústria", () => {
    expect(faltam({ ...COMPLETA, atividades: ["Fabricar (indústria)"] })).toEqual(["linhasProducao"]);
  });

  it("não pede CPF nem RG: a proposta é da parceira", () => {
    expect(def.etapas.flatMap((e) => e.campos).filter((c) => c.tipo === "cpf" || /\bRG\b/.test(c.rotulo))).toEqual([]);
  });

  it("usa o aviso de dados da parceira, porque as respostas saem da TreinaVISA", () => {
    expect(def.seusDados).toBe("parceira");
    expect(inicial.seusDados).toBe("diagnostico");
  });

  it("o link abre sem login, e o formulário sai só com a marca, sem consultora no cabeçalho", async () => {
    expect(isPublicPath("/triagem/farmacia")).toBe(true);
    const pedido = (caminho: string, init: { method?: string; body?: string } = {}) =>
      new NextRequest(`https://formularios.test${caminho}`, { ...init, headers: { "x-forwarded-for": "10.9.0.1", "content-type": "application/json" } });
    const res = await comecar(pedido("/api/triagem/farmacia", { method: "POST", body: JSON.stringify({ nome: "Dona da Farmácia", email: "dona@farmacia.test" }) }), { params: { link: "farmacia" } });
    expect(res.status).toBe(201);
    const { codigo } = (await res.json()) as { codigo: string };
    const visao = await (await abrir(pedido(`/api/f/${codigo}`), { params: { token: codigo } })).json();
    expect(visao.consultora).toBeNull();
    expect(visao.definicao.titulo).toBe("Triagem farmacêutica");
    expect((await prisma.convite.findFirstOrThrow()).produto).toBe("Serviços farmacêuticos");
  });

  it("nenhum texto com travessão", () => {
    expect(JSON.stringify([farmaceutica, diagnostico])).not.toMatch(/[—–]/);
  });
});

describe("diagnóstico inicial: hospital", () => {
  const base: Dados = { atividade: "Hospital", situacao: "Ainda vou abrir" };

  it("pergunta setores e leitos, e pula aparelho, procedimento e trabalho como autônoma", () => {
    const f = faltam(base, inicial);
    expect(f).toEqual(expect.arrayContaining(["hospitalSetores", "hospitalLeitos"]));
    for (const c of ["aparelhos", "invasivosTipo", "constituicao"]) expect(f).not.toContain(c);
  });

  it("clínica continua com as perguntas dela", () => {
    const f = faltam({ ...base, atividade: "Clínica, consultório ou serviço de saúde" }, inicial);
    expect(f).toEqual(expect.arrayContaining(["aparelhos", "invasivosTipo", "constituicao"]));
    expect(f).not.toContain("hospitalSetores");
  });
});
