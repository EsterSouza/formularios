/**
 * Pasta personalizada de serviço de alimentação (PV-045, 05/12/2026): o formulário da Ana Roberta
 * no lugar de aparelhos e serviços, com blocos próprios para cada tipo de serviço.
 */
import { describe, expect, it } from "vitest";
import { calcularPendencias } from "@/lib/pasta/pendencias";
import { secoesDaResposta } from "@/lib/pasta/leitura";
import { ARQUIVOS_ALIMENTACAO, ATIVIDADE_ALIMENTACAO, PERGUNTAS_ALIMENTACAO, TIPOS_ALIMENTACAO, faltasDaAlimentacao } from "@/lib/pasta/alimentacao";
import { ATIVIDADES } from "@/lib/pasta/opcoes";
import { chaveValida, tipoAceito } from "@/lib/pasta/arquivos";
import { isPublicPath } from "@/lib/auth/authorization";

const blocos = Object.values(PERGUNTAS_ALIMENTACAO).flat();
const campos = blocos.flatMap((b) => b.campos);

/** Só o tipo marcado; as perguntas sempre visíveis respondidas com a primeira opção ou um texto. */
function respostaDe(tipos: string[], extra: Record<string, string | string[]> = {}): Record<string, string | string[]> {
  const d: Record<string, string | string[]> = {};
  for (const c of campos) {
    if (c.tipo === "multipla") d[c.id] = [c.opcoes![0]];
    else if (c.tipo === "escolha") d[c.id] = c.opcoes![0];
    else if (c.tipo === "numero") d[c.id] = "12";
    else d[c.id] = "Resposta da cliente";
  }
  return { ...d, tipos, emCasa: "Não", ...extra };
}

const RESPOSTA = {
  cad: { cnpj: "00000000000000", rf: { razao: "Restaurante" }, confere: "sim", ativ: ATIVIDADE_ALIMENTACAO, func: "sim", horario: "Seg a sáb, 11h às 15h", versao: "Pasta digital" },
  papel: "admin",
  equipe: [{ nome: "Maria Cozinheira", vinc: "CLT", prof: "Cozinheira", turno: "Seg a sáb, 7h às 15h" }],
  est: { amb: ["Cozinha ou área de preparo", "Estoque seco ou despensa"], dml: "Tem, só nosso", res: "Outro", resOutro: "Lixeira da rua" },
  terc: [
    { serv: "Dedetização", nome: "Dedetiza Já", cnpj: "", ns: true },
    { serv: "Limpeza da caixa d'água", ns: true },
  ],
  termos: true,
  autoriza: "Não autorizo",
  alim: respostaDe(["Restaurante (à la carte, self-service ou por quilo)"]),
};

const ARQUIVOS = { espaco: [{}], logo: [{}], rubrica: [{}] } as never;
const travas = (r: Record<string, unknown>, arq = ARQUIVOS) => calcularPendencias(r, arq).filter((p) => p.bloqueia);

describe("alimentação: perguntas", () => {
  it("o link da Ana abre sem login, e só ele", () => {
    expect(isPublicPath("/pasta-alimentacao")).toBe(true);
    expect(isPublicPath("/formularios/pasta-alimentacao")).toBe(false);
    expect(isPublicPath("/pasta-alimentacao-x")).toBe(false);
  });

  it("a atividade não aparece no Cadastro da Ester: alimentação tem link próprio, da Ana", () => {
    expect(ATIVIDADES).not.toContain(ATIVIDADE_ALIMENTACAO);
  });

  it("ids únicos e condições que apontam para campos que existem", () => {
    const ids = campos.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of [...campos, ...blocos]) if (c.mostrarSe) expect(ids).toContain(c.mostrarSe.campo);
    for (const c of campos) if (c.tipo === "escolha" || c.tipo === "multipla") expect(c.opcoes?.length).toBeGreaterThan(1);
    // Condição de bloco por tipo usa um tipo que existe na lista.
    for (const b of blocos) if (b.mostrarSe?.campo === "tipos") for (const t of b.mostrarSe.igual) expect(TIPOS_ALIMENTACAO).toContain(t);
  });

  it("cobre as 17 seções do formulário da Ana", () => {
    const ids = new Set(campos.map((c) => c.id));
    const daAna = [
      "tipos", "telefone", "inscricoes", "responsavelLegal", "rtNome", // 1 dados da empresa
      "volume", "setores", "setoresQuais", // 2 funcionamento
      "piso", "parede", "teto", "telas", "ralos", // 3 estrutura
      "aguaOrigem", "caixa", "caixaFreq", "cloro", // 4 água
      "dedetizadora", "pragasFreq", "pragasData", "pragasRegistro", // 5 pragas
      "manipuladores", "uniforme", "uniformeDesc", "epi", "aso", "asoFreq", "treinamento", "treinamentoFreq", // 6 manipuladores
      "produtosLimpeza", "fichaTecnica", "diluicao", "freqBancadas", "freqPiso", "freqParedes", "freqEquipamentos", "freqUtensilios", // 7 higienização
      "hortifruti", "hortiProduto", "hortiTempo", "hortiMetodo", // 8 hortifrúti
      "armazenamento", "validade", "metodo", "identificados", // 9 armazenamento
      "termometro", "equipFrio", "tempFreq", "tempGeladeira", "tempFreezer", "tempDistribuicao", // 10 temperatura
      "descongelamento", // 11
      "amostras", "amostrasOnde", "amostrasTempo", // 12
      "lixo", "lixoFreq", "lixeiras", "oleo", // 13 resíduos
      "manutencao", "manutFreq", "manutQuem", "equipPrincipais", // 14
      "transporte", "transporteTipo", "transporteTemp", // 15
      "docsTem", // 16 documentação
    ];
    for (const id of daAna) expect(ids.has(id), id).toBe(true);
  });

  it("todo anexo é um campo aceito pelo servidor, e a lista da equipe aceita planilha", () => {
    const chaves = [...Object.keys(ARQUIVOS_ALIMENTACAO), "alimEquipe"];
    expect(chaves).toEqual(expect.arrayContaining(["alimDocs", "alimCardapio", "alimEstrutura"]));
    for (const c of chaves) expect(chaveValida(c)).toBe(true);
    expect(tipoAceito("alimDocs", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(true);
    expect(tipoAceito("alimEquipe", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toBe(true);
  });
});

describe("alimentação: pendências", () => {
  it("resposta completa envia, sem aparelhos, serviços, materiais nem empresa de coleta", () => {
    expect(travas(RESPOSTA)).toEqual([]);
  });

  it("pergunta obrigatória em branco trava na etapa certa", () => {
    const faltas = travas({ ...RESPOSTA, alim: { ...RESPOSTA.alim, volume: "", lixo: "" } });
    expect(faltas).toContainEqual(expect.objectContaining({ texto: "Falta responder: Quantas refeições ou pedidos por dia, em média.", etapa: 2 }));
    expect(faltas).toContainEqual(expect.objectContaining({ texto: "Falta responder: Quem recolhe o lixo.", etapa: 3 }));
  });

  it("o bloco de cada tipo só cobra quando o tipo é marcado", () => {
    const restaurante = RESPOSTA.alim;
    const textos = (d: Record<string, unknown>) => faltasDaAlimentacao(d).map((f) => f.texto);
    // Restaurante: food truck não cobra, mesmo sem resposta.
    expect(textos({ ...restaurante, ftAgua: "" })).toEqual([]);
    // Marcou food truck: a água e a cozinha de apoio passam a valer.
    const foodTruck = { ...restaurante, tipos: ["Food truck, quiosque ou ambulante"], ftAgua: "", ftApoio: "Sim", ftApoioEnd: "" };
    expect(textos(foodTruck)).toEqual([
      "Falta responder: De onde vem a água.",
      "Falta responder: Endereço da cozinha de apoio.",
    ]);
    // Bufê: tempo entre o preparo e o serviço.
    expect(textos({ ...restaurante, tipos: ["Bufê, eventos ou casa de festas"], eventosTempo: "" })).toContain(
      "Falta responder: Quanto tempo passa entre o fim do preparo e o serviço no evento."
    );
    // Self-service pede o protetor salivar; à la carte não.
    expect(textos({ ...restaurante, servir: ["Self-service"], protetor: "" })).toEqual(["Falta responder: O balcão do self-service tem protetor salivar."]);
    expect(textos({ ...restaurante, servir: ["À la carte"], protetor: "" })).toEqual([]);
  });

  it("cozinha em casa abre as perguntas da casa", () => {
    const textos = faltasDaAlimentacao({ ...RESPOSTA.alim, emCasa: "Sim", casaSeparacao: "" }).map((f) => f.texto);
    expect(textos).toEqual(["Falta responder: A cozinha de produção é separada da cozinha da família."]);
  });

  it("preparo de risco abre o controle dele", () => {
    const textos = (preparos: string[]) =>
      faltasDaAlimentacao({ ...RESPOSTA.alim, preparos, oleoTroca: "", peixeOrigem: "", rotulo: [] }).map((f) => f.texto);
    expect(textos(["Carnes, aves ou peixes cozidos ou assados"])).toEqual([]);
    expect(textos(["Frituras"])).toEqual(["Falta responder: Quando você troca o óleo da fritura."]);
    expect(textos(["Peixe cru (sushi, sashimi, ceviche)"])).toEqual(["Falta responder: De quem você compra o peixe servido cru e como ele chega."]);
    expect(textos(["Produtos embalados com rótulo"])).toEqual(["Falta responder: O que vai no rótulo hoje."]);
  });

  it("pergunta que depende de um \"Sim\" só aparece depois dele", () => {
    const base = RESPOSTA.alim;
    const textos = (d: Record<string, unknown>) => faltasDaAlimentacao(d).map((f) => f.texto);
    expect(textos({ ...base, dedetizadora: "Não", pragasFreq: "" })).toEqual([]);
    expect(textos({ ...base, dedetizadora: "Sim", pragasFreq: "" })).toEqual(["Falta responder: De quanto em quanto tempo a empresa vem."]);
    expect(textos({ ...base, transporte: "Não", transporteTipo: [], transporteTemp: "" })).toEqual([]);
    expect(textos({ ...base, hortifruti: "Não usamos", hortiProduto: "", hortiTempo: "" })).toEqual([]);
  });

  it("foto ou arquivo do assunto dispensa o que se escreve; o que se marca continua", () => {
    const d = { ...RESPOSTA.alim, cardapio: "", produtosLimpeza: [], preparos: [] };
    const textos = (arq: string[]) => faltasDaAlimentacao(d, (c) => arq.includes(c)).map((f) => f.texto);
    expect(textos([])).toHaveLength(3);
    expect(textos(["alimCardapio", "alimLimpeza"])).toEqual([
      "Falta responder: Quais destes preparos você faz.",
      "Falta responder: Quais produtos de limpeza vocês usam.",
    ]);
  });

  it("respostas padronizadas: o que tem poucos jeitos de responder é de marcar (05/12)", () => {
    const porId = Object.fromEntries(campos.map((c) => [c.id, c]));
    const deMarcar = ["oleoTroca", "maionese", "resfriamento", "fornecedores", "armazenamento", "tempGeladeira", "amostrasTempo", "embalagem", "tempoEntrega",
      "exposicao", "montagem", "porcionamento", "eventosTempo", "ftAgua", "refeicoes", "casaSeparacao", "uniformeDesc", "epi", "treinamentoFreq",
      "produtosLimpeza", "freqBancadas", "freqPiso", "freqParedes", "freqEquipamentos", "freqUtensilios", "hortiProduto", "hortiTempo", "lixo", "manutFreq", "equipPrincipais"];
    for (const id of deMarcar) expect(porId[id]?.opcoes?.length, id).toBeGreaterThan(1);
    // Texto livre só onde a resposta é única de cada cliente.
    expect(campos.filter((c) => c.tipo === "texto" || c.tipo === "textoLongo").length).toBeLessThanOrEqual(19);
  });

  it("equipe: lista em arquivo dispensa o cadastro; sem carga horária obrigatória", () => {
    const equipe = [{ nome: "", vinc: "", prof: "" }];
    const daEquipe = (arq: Record<string, unknown[]>) => travas({ ...RESPOSTA, equipe }, arq as never).filter((p) => p.etapa === 1).map((p) => p.texto);
    expect(daEquipe(ARQUIVOS as never)).toContain("Falta o nome da pessoa 1 da equipe.");
    expect(daEquipe({ ...(ARQUIVOS as object), alimEquipe: [{}] } as never)).toEqual([]);
    expect(travas({ ...RESPOSTA, equipe: [] }).map((p) => p.texto)).toContain("Falta cadastrar a equipe do negócio.");
  });

  it("fora da alimentação nada muda", () => {
    const textos = travas({ ...RESPOSTA, cad: { ...RESPOSTA.cad, ativ: "Consultório de saúde" } }).map((p) => p.texto);
    expect(textos).toContain("Falta cadastrar os aparelhos ou marcar que não usa.");
    expect(textos).toContain("Falta responder sobre os materiais que entram na pele.");
    expect(textos.some((t) => t.startsWith("Falta responder: Quantas refeições"))).toBe(false);
  });
});

describe("alimentação: painel", () => {
  it("mostra os blocos do serviço no lugar de aparelhos e serviços, só os do tipo marcado", () => {
    const titulos = secoesDaResposta(RESPOSTA, "Pasta digital").map((s) => s.titulo);
    expect(titulos).toEqual(expect.arrayContaining(["Seu negócio", "Cardápio e produção", "Distribuição", "Controle de pragas", "Documentos que você já tem", "Estrutura"]));
    expect(titulos).not.toContain("Aparelhos");
    expect(titulos).not.toContain("Serviços");
    expect(titulos).not.toContain("Food truck, quiosque ou ambulante");
    expect(titulos).not.toContain("Produção dentro de casa");
    expect(titulos.indexOf("Quem atende")).toBeLessThan(titulos.indexOf("Seu negócio"));
  });
});
