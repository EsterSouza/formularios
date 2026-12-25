/** A pergunta "Onde você viu a gente pela primeira vez?" e as respostas das páginas de diagnóstico (25/12/2026). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { POST as receber } from "@/app/api/integracao/diagnostico/route";
import { CATALOGO, garantirTriagem } from "@/lib/catalogo";
import { definicaoSchema } from "@/lib/definicao";
import { lerDaPagina } from "@/lib/diagnosticoDaPagina";
import { envioParaN8n } from "@/lib/n8n";
import { comOndeViu, ONDE_VIU } from "@/lib/ondeViu";
import { fichaDoConvite } from "@/lib/painel";
import { calcularPendencias as pendenciasDaPasta } from "@/lib/pasta/pendencias";
import { alertasDe, calcularPendencias } from "@/lib/regras";
import { prisma } from "@/lib/prisma";
import satisfacao from "@/modelos/satisfacao-pasta.json";

const SEGREDO = "segredo-so-dos-testes-da-pagina";
let ip = 0;
const mandar = (corpo: unknown, segredo: string | null = SEGREDO) =>
  receber(
    new NextRequest("https://formularios.test/api/integracao/diagnostico", {
      method: "POST",
      body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
      headers: { "x-forwarded-for": `10.9.0.${++ip}`, ...(segredo ? { "x-form-token": segredo } : {}) },
    })
  );

/** O corpo que a função `paraOErp` das duas páginas monta. */
const corpo = (extra: object = {}, campos: object = {}) => ({
  evento_id: "lead-1",
  formulario: "diagnostico-sanitario",
  site: "lp-diagnostico",
  enviado_em: "2026-12-20T15:00:00.000Z",
  nome: "Dona da Clínica",
  email: "Dona@Clinica.test",
  telefone: "21999990000",
  mensagem: "Risco alto.",
  campos: {
    servico: "Clínica ou consultório", momento: "Com licença", h1: "Sim", h2: "Não", h3: "Não tenho certeza", h4: "Sim", h5: "Não se aplica", h6: "Sim", h7: "Sim",
    metodo: "Vistoria", conferido: "", nivel: "Alto", destino: "Vistoria", segundo: "Pasta personalizada", ab_variant: "b", ...campos,
  },
  utm: { source: "meta", medium: "paid", campaign: "camp", content: "AD07|123", term: "" },
  pagina: "/?v=b",
  ...extra,
});

beforeEach(async () => {
  await prisma.evento.deleteMany();
  await prisma.resposta.deleteMany();
  await prisma.convite.deleteMany();
  await prisma.formularioVersao.deleteMany();
  await prisma.formulario.deleteMany();
  vi.stubEnv("DIAGNOSTICO_SEGREDO", SEGREDO);
});

describe("onde viu a gente pela primeira vez", () => {
  it("entra uma vez só, obrigatória, no fim da primeira etapa de todo formulário", async () => {
    for (const item of CATALOGO.filter((i) => i.modelo)) {
      await garantirTriagem(item);
      const v = await prisma.formularioVersao.findFirstOrThrow({ where: { formulario: { slug: item.slug } } });
      const def = definicaoSchema.parse(v.definicao);
      expect(def.etapas[0].campos.at(-1), item.slug).toMatchObject({ id: ONDE_VIU, obrigatorio: true });
      expect(def.etapas.flatMap((e) => e.campos).filter((c) => c.id === ONDE_VIU)).toHaveLength(1);
    }
    const pesquisa = comOndeViu(definicaoSchema.parse(satisfacao));
    expect(comOndeViu(pesquisa)).toBe(pesquisa);
  });

  it("na pasta, trava quem não respondeu e não cobra quem enviou antes da pergunta", () => {
    const frase = (cad: object) => pendenciasDaPasta({ cad } as never, {} as never).filter((p) => /onde você viu a gente/.test(p.texto));
    expect(frase({})).toHaveLength(0);
    expect(frase({ ondeViu: "" })).toMatchObject([{ bloqueia: true }]);
    expect(frase({ ondeViu: "Outro", ondeViuOutro: "" })).toHaveLength(1);
    expect(frase({ ondeViu: "Outro", ondeViuOutro: "Palestra" })).toHaveLength(0);
    expect(frase({ ondeViu: "Google" })).toHaveLength(0);
  });

  it("vai para o ERP, do formulário e da pasta", () => {
    const base = { respostaId: "r1", conviteId: "c1", convite: { nome: "A", email: "a@b.com" }, enviadaEm: new Date() };
    expect(envioParaN8n({ ...base, slug: "x", pasta: false, dados: { ondeViu: "Outro", _outro: { ondeViu: "Palestra" } } }).campos).toMatchObject({ onde_viu: "Outro: Palestra" });
    expect(envioParaN8n({ ...base, slug: "x", pasta: true, dados: { cad: { ondeViu: "Google" } } }).campos).toMatchObject({ onde_viu: "Google" });
    expect(envioParaN8n({ ...base, slug: "x", pasta: true, dados: {} }).campos).not.toHaveProperty("onde_viu");
  });
});

describe("respostas das páginas de diagnóstico", () => {
  it("sem segredo ou com segredo errado não entra; sem a variável, fica fechada", async () => {
    expect((await mandar(corpo(), null)).status).toBe(401);
    expect((await mandar(corpo(), "outro")).status).toBe(401);
    vi.stubEnv("DIAGNOSTICO_SEGREDO", "");
    expect((await mandar(corpo(), "")).status).toBe(401);
    expect(await prisma.convite.count()).toBe(0);
  });

  it("corpo fora do formato é 422 e nada é gravado", async () => {
    for (const ruim of ["{", {}, corpo({ formulario: "constructor" }), corpo({ evento_id: "" }), corpo({ nome: "" }), corpo({ email: "x" })]) expect((await mandar(ruim)).status).toBe(422);
    expect(await prisma.convite.count()).toBe(0);
  });

  it("grava como enviada, uma vez só, e a ficha mostra respostas, risco e anúncio", async () => {
    expect((await mandar(corpo())).status).toBe(201);
    expect((await mandar(corpo())).status).toBe(200);
    const convites = await prisma.convite.findMany();
    expect(convites).toHaveLength(1);
    const f = (await fichaDoConvite(convites[0].id))!;
    expect(f).toMatchObject({ situacao: "Enviado", produto: "Página do diagnóstico", email: "dona@clinica.test", pendencias: [] });
    expect(f.enviadoEm?.toISOString()).toBe("2026-12-20T15:00:00.000Z");
    expect(f.secoes[0]).toMatchObject({ titulo: "Como chegou" });
    expect(f.secoes[0].linhas).toContainEqual(["Anúncio", "AD07|123"]);
    expect(f.secoes[0].linhas).toContainEqual(["Indicado para a pessoa", "Vistoria, depois Pasta personalizada"]);
    expect(f.alertas).toContain("Risco alto: não tem responsável técnico em todo o horário.");
    expect(f.alertas).toContain("Não tem certeza sobre POP de cada procedimento.");
    // A página já avisa o ERP: daqui não sai um segundo aviso.
    expect(await prisma.evento.count()).toBe(0);
  });

  it("todo rótulo que as páginas mandam vira uma opção do formulário", () => {
    const comuns = { momento: ["Vai abrir", "Com licença", "Sem licença ou vencida", "Recebeu visita, auto ou notificação"], conferido: ["Nunca", "Há mais de um ano", "Neste ano"] };
    const paginas = {
      "diagnostico-sanitario": { ...comuns, servico: ["Estética e harmonização", "Clínica ou consultório", "Ambulatório", "Outro serviço de saúde"], metodo: ["Pasta pronta", "Pasta personalizada", "Vistoria", "Consultoria 360º", "Ainda não sei"] },
      "diagnostico-alimentos": { ...comuns, servico: ["Restaurante", "Lanchonete, cafeteria ou padaria", "Confeitaria ou produção em casa", "Cozinha industrial ou UAN", "Outro serviço de alimentação"], metodo: ["Pasta pronta", "Pasta personalizada", "Vistoria", "Consultoria", "Ainda não sei"] },
    };
    for (const [formulario, campos] of Object.entries(paginas))
      for (const [campo, rotulos] of Object.entries(campos))
        for (const rotulo of rotulos) {
          const r = lerDaPagina(corpo({ formulario }, { [campo]: rotulo }));
          if ("erro" in r) throw new Error(r.erro);
          expect(r.dados[campo], `${formulario} ${campo} ${rotulo}`).toBeTruthy();
        }
    const abrir = lerDaPagina(corpo({}, { momento: "Vai abrir", h1: "Não" }));
    if ("erro" in abrir) throw new Error(abrir.erro);
    expect(abrir.dados).toMatchObject({ h1Abrir: "Não", h5: "Não esterilizo no local" });
    expect(abrir.dados.h1).toBeUndefined();
  });

  it("no link, a forma de resolver só é pedida a quem tem pendência", () => {
    const def = definicaoSchema.parse(CATALOGO.find((i) => i.slug === "diagnostico-sanitario")!.modelo);
    const tudoSim = Object.fromEntries(["h1", "h2", "h3", "h4", "h5", "h6", "h7"].map((h) => [h, "Sim"]));
    const base = { nome: "A", email: "a@b.com", telefone: "21999990000", servico: "Ambulatório", momento: "Funciono com licença", conferido: "Nunca" };
    expect(calcularPendencias(def, { ...base, ...tudoSim })).toEqual([]);
    expect(calcularPendencias(def, { ...base, ...tudoSim, h7: "Não" }).map((p) => p.campo)).toEqual(["metodo"]);
    expect(alertasDe(def, { ...base, ...tudoSim })).toEqual([]);
  });
});
