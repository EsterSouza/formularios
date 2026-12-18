/**
 * Pasta personalizada de ILPI (04/12/2026): a ILPI troca aparelhos e serviços pelas perguntas da
 * casa, pede carga horária e turno de cada pessoa da equipe e mostra tudo no painel.
 */
import { describe, expect, it } from "vitest";
import { calcularPendencias } from "@/lib/pasta/pendencias";
import { secoesDaResposta } from "@/lib/pasta/leitura";
import { ARQUIVOS_ILPI, ATIVIDADE_ILPI, PERGUNTAS_ILPI, faltasDaIlpi } from "@/lib/pasta/ilpi";
import { chaveValida, tipoAceito } from "@/lib/pasta/arquivos";

const campos = Object.values(PERGUNTAS_ILPI).flat().flatMap((b) => b.campos);

/** Uma resposta que preenche cada pergunta obrigatória com algo que vale. */
function ilpiCompleta(): Record<string, string | string[]> {
  const d: Record<string, string | string[]> = {};
  for (const c of campos) {
    if (c.tipo === "multipla") d[c.id] = [c.opcoes![0]];
    else if (c.tipo === "escolha") d[c.id] = c.opcoes![0];
    else if (c.tipo === "numero") d[c.id] = "4";
    else d[c.id] = "Resposta da casa";
  }
  return d;
}

const RESPOSTA_ILPI = {
  cad: { cnpj: "00000000000000", rf: { razao: "Lar" }, confere: "sim", ativ: ATIVIDADE_ILPI, func: "sim", horario: "24 horas", versao: "Pasta digital", telefone: "(21) 3333-4444", mesmoEmail: true },
  papel: "admin",
  equipe: [{ nome: "Ana Enfermeira", vinc: "CLT", prof: "Enfermeira", num: "123", uf: "RJ", cargo: "Responsável técnica", carga: "40 horas", turno: "Segunda a sexta, 8h às 17h" }],
  est: {
    amb: ["Dormitórios", "Refeitório"],
    dml: "Tem, só nosso",
    res: "Abrigo de resíduos próprio",
    nsColeta: true,
    ester: "Todos os materiais são descartáveis",
    refri: "Não",
  },
  terc: [
    { serv: "Dedetização", ns: true },
    { serv: "Limpeza da caixa d'água", ns: true },
  ],
  termos: true,
  autoriza: "Não autorizo",
  ilpi: ilpiCompleta(),
};

const ARQUIVOS = { espaco: [{}], logo: [{}], rubrica: [{}], ilpiPlanta: [{}] } as never;
const travas = (r: Record<string, unknown>) => calcularPendencias(r, ARQUIVOS).filter((p) => p.bloqueia);

describe("ILPI: perguntas", () => {
  it("ids únicos e condições que apontam para campos que existem", () => {
    const ids = campos.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of campos) if (c.mostrarSe) expect(ids).toContain(c.mostrarSe.campo);
    for (const c of campos) if (c.tipo === "escolha" || c.tipo === "multipla") expect(c.opcoes?.length).toBeGreaterThan(1);
  });

  it("todo anexo da ILPI é um campo aceito pelo servidor", () => {
    const chaves = Object.keys(ARQUIVOS_ILPI);
    expect(chaves).toEqual(expect.arrayContaining(["ilpiDocs", "ilpiPlanta", "ilpiCronograma", "ilpiContrato", "ilpiEnfermagem"]));
    for (const c of chaves) expect(chaveValida(c)).toBe(true);
    const word = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    expect(tipoAceito("ilpiContrato", word)).toBe(true);
    expect(tipoAceito("ilpiPlanta", word)).toBe(true);
  });
});

describe("ILPI: pendências", () => {
  it("resposta completa envia, sem pedir aparelhos nem serviços", () => {
    expect(travas(RESPOSTA_ILPI)).toEqual([]);
  });

  it("pergunta obrigatória em branco trava na etapa certa", () => {
    const { grau3: _g, metas: _m, ...resto } = RESPOSTA_ILPI.ilpi;
    const faltas = travas({ ...RESPOSTA_ILPI, ilpi: resto });
    expect(faltas).toContainEqual(expect.objectContaining({ texto: "Falta responder: Residentes de grau III hoje.", etapa: 2 }));
    expect(faltas).toContainEqual(expect.objectContaining({ texto: "Falta responder: Quais são as metas da gestão para este ano.", etapa: 3 }));
  });

  it("pergunta condicional só conta quando aparece; \"Outro\" pede o texto", () => {
    const base = RESPOSTA_ILPI.ilpi;
    // Centro-dia não marcado: o horário do centro-dia não é cobrado.
    expect(faltasDaIlpi({ ...base, centroDia: "" }).map((f) => f.texto)).not.toContain("Falta responder: Horário do centro-dia.");
    expect(faltasDaIlpi({ ...base, modalidades: ["Centro-dia (day use)"], centroDia: "" }).map((f) => f.texto)).toContain("Falta responder: Horário do centro-dia.");
    expect(faltasDaIlpi({ ...base, agua: "Outro" }).map((f) => f.texto)).toContain("Falta responder: Qual água os residentes bebem.");
    expect(faltasDaIlpi({ ...base, agua: "Outro", aguaOutro: "Poço artesiano com cloração" }, () => true)).toEqual([]);
  });

  it("foto ou arquivo do assunto dispensa tudo o que se escreve; o que se marca continua", () => {
    const base = RESPOSTA_ILPI.ilpi;
    const textos = (d: Record<string, unknown>, arq: string[]) => faltasDaIlpi(d, (c) => arq.includes(c)).map((f) => f.texto);
    const semEscrita = { ...base, rescisao: "", mensalidade: "", vencimento: "" };
    expect(textos(semEscrita, ["ilpiPlanta"])).toHaveLength(3);
    expect(textos(semEscrita, ["ilpiPlanta", "ilpiContrato"])).toEqual([]);
    // Pergunta de marcar leva segundos: continua cobrada.
    expect(textos({ ...semEscrita, insumos: "" }, ["ilpiPlanta", "ilpiContrato"])).toEqual([
      "Falta responder: Fraldas, remédios e produtos de higiene entram na mensalidade.",
    ]);
    // Número também é escrita: a ficha de admissão dispensa a contagem de quartos.
    expect(textos({ ...base, quartos: "" }, ["ilpiPlanta", "ilpiResidentes"])).toEqual([]);
    // O anexo de um assunto não dispensa outro.
    expect(textos(semEscrita, ["ilpiPlanta", "ilpiCozinha"])).toHaveLength(3);
  });

  it("responsável técnico: nome completo, profissão e conselho, mesmo com os documentos da casa", () => {
    const base = RESPOSTA_ILPI.ilpi;
    const semRt = { ...base, rtNome: "", rtProfissao: "", rtConselho: "", metas: "" };
    expect(faltasDaIlpi(semRt, (c) => ["ilpiPlanta", "ilpiDocs"].includes(c)).map((f) => f.texto)).toEqual([
      "Falta responder: Nome completo do responsável técnico.",
      "Falta responder: Profissão do responsável técnico.",
      "Falta responder: Conselho e número de registro do responsável técnico.",
    ]);
  });

  it("lista da equipe em arquivo dispensa o cadastro de uma por uma", () => {
    const equipe = [{ nome: "", vinc: "", prof: "", carga: "", turno: "" }];
    const daEquipe = (arq: Record<string, unknown[]>) =>
      calcularPendencias({ ...RESPOSTA_ILPI, equipe }, arq as never).filter((p) => p.bloqueia && p.etapa === 1).map((p) => p.texto);
    expect(daEquipe(ARQUIVOS as never)).toContain("Falta cadastrar a equipe da casa.");
    expect(daEquipe({ ...(ARQUIVOS as object), ilpiEquipe: [{}] } as never)).toEqual([]);
    const planilha = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    expect(tipoAceito("ilpiEquipe", planilha)).toBe(true);
    expect(tipoAceito("ilpiEquipe", "text/csv")).toBe(true);
    expect(tipoAceito("ilpiDocs", planilha)).toBe(false);
  });

  it("foto do cronograma substitui as atividades; sistema, lavanderia de fora e taxa de enxoval pedem o detalhe", () => {
    const base = RESPOSTA_ILPI.ilpi;
    const textos = (d: Record<string, unknown>, arq: string[] = ["ilpiPlanta"]) => faltasDaIlpi(d, (c) => arq.includes(c)).map((f) => f.texto);
    expect(textos({ ...base, lazer: "" })).toEqual(["Falta responder: Quais atividades a casa oferece em cada dia da semana."]);
    expect(textos({ ...base, lazer: "" }, ["ilpiPlanta", "ilpiCronograma"])).toEqual([]);
    expect(textos({ ...base, prontuario: "Sistema no computador", sistema: "" })).toEqual(["Falta responder: Qual é o nome do sistema."]);
    expect(textos({ ...base, lavanderia: "Lavanderia terceirizada", lavanderiaEmpresa: "" })).toEqual(["Falta responder: Nome e CNPJ da lavanderia."]);
    expect(textos({ ...base, enxoval: "A casa, com taxa de enxoval", enxovalTaxa: "" })).toEqual(["Falta responder: Valor da taxa de enxoval e quando é cobrada."]);
    expect(textos({ ...base, escalas: ["Outro"], escalasOutro: "" })).toEqual(["Falta responder: Quais avaliações a equipe já usa."]);
  });

  it("planta atualizada substitui a descrição da casa; sem planta, a descrição é cobrada", () => {
    const { pavimentos: _p, comodos: _c, ...base } = RESPOSTA_ILPI.ilpi;
    const comPlanta = { ...base, planta: "Tenho e vou enviar" };
    expect(faltasDaIlpi(comPlanta, () => true)).toEqual([]);
    expect(faltasDaIlpi(comPlanta, () => false).map((f) => f.texto)).toEqual(["Falta enviar: Planta ou projeto da casa."]);
    const semPlanta = faltasDaIlpi({ ...base, planta: "Não tenho, ou a casa mudou depois da planta" }, () => false).map((f) => f.texto);
    expect(semPlanta).toEqual(["Falta responder: Quantos andares a casa tem.", "Falta responder: Descreva a casa andar por andar."]);
    // A segurança vale nos dois caminhos.
    expect(faltasDaIlpi({ ...comPlanta, seguranca: [] }, () => true).map((f) => f.texto)).toEqual(["Falta responder: O que a casa tem para a segurança dos residentes."]);
  });

  it("cada pessoa da equipe precisa de carga horária e turno", () => {
    const equipe = [{ ...RESPOSTA_ILPI.equipe[0], carga: "", turno: "" }];
    const textos = travas({ ...RESPOSTA_ILPI, equipe }).map((p) => p.texto);
    expect(textos).toEqual(expect.arrayContaining(['Falta a carga horária de "Ana Enfermeira".', 'Falta o turno ou a escala de "Ana Enfermeira".']));
  });

  it("fora da ILPI nada muda: aparelhos e serviços continuam cobrados", () => {
    const textos = travas({ ...RESPOSTA_ILPI, cad: { ...RESPOSTA_ILPI.cad, ativ: "Consultório de saúde" } }).map((p) => p.texto);
    expect(textos).toContain("Falta cadastrar os aparelhos ou marcar que não usa.");
    expect(textos).toContain("Falta cadastrar pelo menos um serviço.");
    expect(textos.some((t) => t.startsWith("Falta responder:"))).toBe(false);
  });
});

describe("ILPI: painel", () => {
  it("mostra os blocos da casa no lugar de aparelhos e serviços, e a equipe com carga e turno", () => {
    const secoes = secoesDaResposta(RESPOSTA_ILPI, "Pasta digital");
    const titulos = secoes.map((s) => s.titulo);
    expect(titulos).toEqual(expect.arrayContaining(["Residentes e acomodações", "Enfermagem", "Contrato com a família", "Gestão", "Estrutura", "Termos"]));
    expect(titulos).not.toContain("Aparelhos");
    expect(titulos).not.toContain("Serviços");
    expect(titulos.indexOf("Quem atende")).toBeLessThan(titulos.indexOf("Residentes e acomodações"));
    expect(titulos.indexOf("Gestão")).toBeLessThan(titulos.indexOf("Estrutura"));
    const equipe = secoes.find((s) => s.titulo === "Quem atende")!.linhas.map((l) => l[1]).join(" ");
    expect(equipe).toContain("Responsável técnica");
    expect(equipe).toContain("40 horas");
  });
});

describe("cronograma de atividades da ILPI (09/12/2026)", () => {
  it("aceita Word, além de foto e PDF", async () => {
    const { tipoAceito } = await import("@/lib/pasta/arquivos");
    expect(tipoAceito("ilpiCronograma", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(true);
    expect(tipoAceito("ilpiCronograma", "application/msword")).toBe(true);
    expect(tipoAceito("ilpiCronograma", "application/pdf")).toBe(true);
  });
});

describe("todo campo aceita foto, PDF e Word até 50 MB (09/12/2026)", () => {
  it("só a logo, a assinatura e a etiqueta ficam fora do Word", async () => {
    const { tipoAceito, conferirArquivo } = await import("@/lib/pasta/arquivos");
    const word = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    for (const chave of ["espaco", "projeto", "ilpiPlanta", "ilpiCronograma", "ilpiDocs", "termos"]) {
      expect(tipoAceito(chave, word)).toBe(true);
      expect(tipoAceito(chave, "application/pdf")).toBe(true);
      expect(tipoAceito(chave, "image/jpeg")).toBe(true);
    }
    expect(tipoAceito("logo", word)).toBe(false);
    expect(tipoAceito("rubrica", word)).toBe(false);
    expect(tipoAceito("etabc123", word)).toBe(false);
    expect(conferirArquivo({}, "espaco", "image/jpeg", 50 * 1024 * 1024)).toBeNull();
    expect(conferirArquivo({}, "espaco", "image/jpeg", 50 * 1024 * 1024 + 1)).toMatch(/50 MB/);
  });
});
