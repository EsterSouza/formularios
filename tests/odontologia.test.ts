/**
 * Pasta personalizada de clínica ou consultório odontológico (PV-052, 07/12/2026): as perguntas da
 * clínica no lugar dos serviços, com os aparelhos mantidos.
 */
import { describe, expect, it } from "vitest";
import { calcularPendencias } from "@/lib/pasta/pendencias";
import { secoesDaResposta } from "@/lib/pasta/leitura";
import { ARQUIVOS_ODONTO, ATIVIDADE_ODONTO, PERGUNTAS_ODONTO, PROFISSOES_ODONTO, TERCEIRIZADOS_ODONTO } from "@/lib/pasta/odontologia";
import { ATIVIDADES, CONSELHO } from "@/lib/pasta/opcoes";
import { chaveValida } from "@/lib/pasta/arquivos";

const blocos = Object.values(PERGUNTAS_ODONTO).flat();
const campos = blocos.flatMap((b) => b.campos);
const DENTISTA = "Ana Dentista";
const TSB = "Bia Técnica";

/** Todas as perguntas respondidas: a pessoa da equipe nas de escolher, a primeira opção nas outras. */
function respostaOdonto(extra: Record<string, string | string[]> = {}): Record<string, string | string[]> {
  const d: Record<string, string | string[]> = {};
  for (const c of campos) {
    const opcao = c.daEquipe ? DENTISTA : c.opcoes?.[0] ?? "";
    if (c.tipo === "multipla") d[c.id] = [opcao];
    else if (c.tipo === "escolha") d[c.id] = opcao;
    else if (c.tipo === "numero") d[c.id] = "2";
    else d[c.id] = "UPA do bairro, telefone da recepção";
  }
  return { ...d, ...extra };
}

const RESPOSTA = {
  cad: { cnpj: "00000000000000", rf: { razao: "Clínica Sorriso" }, confere: "sim", ativ: ATIVIDADE_ODONTO, func: "sim", horario: "Seg a sex, 8h às 18h", versao: "Pasta digital", telefone: "(21) 3333-4444", mesmoEmail: true },
  papel: "admin",
  equipe: [
    { nome: DENTISTA, vinc: "PJ", nsCnpj: true, prof: "Cirurgiã-dentista", uf: "RJ", num: "12345" },
    { nome: TSB, vinc: "CLT", prof: "Técnica em saúde bucal (TSB)", uf: "RJ", num: "678" },
  ],
  aparelhos: [{ id: "a1", nome: "Autoclave", reg: "80000000001", sel: true }],
  est: { amb: ["Consultório", "Sala de esterilização"], dml: "Tem, só nosso", res: "Abrigo de resíduos próprio", coleta: "Coleta Rio", nsColeta: true },
  terc: [
    { serv: "Dedetização", ns: true },
    { serv: "Limpeza da caixa d'água", ns: true },
  ],
  termos: true,
  autoriza: "Não autorizo",
  odonto: respostaOdonto(),
};

const ARQUIVOS = { espaco: [{}], logo: [{}], rubrica: [{}] } as never;
const travas = (r: Record<string, unknown>) => calcularPendencias(r, ARQUIVOS).filter((p) => p.bloqueia);

describe("odontologia: perguntas", () => {
  it("a atividade aparece no Cadastro da Ester", () => {
    expect(ATIVIDADES).toContain(ATIVIDADE_ODONTO);
  });

  it("ids únicos e condições que apontam para campos e opções que existem", () => {
    const ids = campos.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const porId = new Map(campos.map((c) => [c.id, c]));
    for (const c of [...campos, ...blocos.flatMap((b) => b.arquivos ?? [])]) {
      if (!c.mostrarSe) continue;
      const alvo = porId.get(c.mostrarSe.campo);
      expect(alvo, c.mostrarSe.campo).toBeDefined();
      for (const v of c.mostrarSe.igual) expect(alvo!.opcoes, `${c.mostrarSe.campo}: ${v}`).toContain(v);
    }
  });

  it("quase tudo é de marcar: escrever, só o hospital, o acidente, o sistema e o número de equipos", () => {
    const escritos = campos.filter((c) => c.tipo === "texto" || c.tipo === "textoLongo" || c.tipo === "numero").map((c) => c.id);
    expect(escritos.sort()).toEqual(["acidente", "equipos", "hospital", "sistema"]);
  });

  it("TSB, ASB e TPD pedem o CRO", () => {
    for (const p of PROFISSOES_ODONTO.slice(0, 3)) expect(CONSELHO[p], p).toBe("CRO");
  });

  it("os anexos são campos de arquivo aceitos", () => {
    for (const chave of Object.keys(ARQUIVOS_ODONTO)) expect(chaveValida(chave), chave).toBe(true);
    expect(TERCEIRIZADOS_ODONTO).toContain("Laboratório de prótese");
  });
});

describe("odontologia: pendências", () => {
  it("tudo respondido: nada trava, sem pedir serviço nem materiais que entram na pele", () => {
    expect(travas(RESPOSTA).map((p) => p.texto)).toEqual([]);
  });

  it("pergunta em branco trava na etapa da clínica (Serviços, índice 3)", () => {
    const r = { ...RESPOSTA, odonto: respostaOdonto({ processamento: "" }) };
    const falta = travas(r).find((p) => /limpo e esterilizado/.test(p.texto));
    expect(falta?.etapa).toBe(3);
  });

  it("sedação abre quem seda e os equipamentos de emergência", () => {
    const r = { ...RESPOSTA, odonto: respostaOdonto({ sedacao: ["Sedação endovenosa"], quemSeda: [], emergencia: [] }) };
    const textos = travas(r).map((p) => p.texto).join(" ");
    expect(textos).toMatch(/Quem faz a sedação/);
    expect(textos).toMatch(/equipamentos a clínica tem/);
  });

  it("sem raio X, não pede supervisor nem laudo", () => {
    const r = { ...RESPOSTA, odonto: respostaOdonto({ raioX: ["Não tem"], supervisor: "", supervisorSubstituto: "" }) };
    expect(travas(r)).toEqual([]);
  });

  it("RT que saiu da equipe: a cliente escolhe de novo", () => {
    const r = { ...RESPOSTA, odonto: respostaOdonto({ rt: "Pessoa que saiu" }) };
    expect(travas(r).map((p) => p.texto)).toContain("Escolha de novo: Quem é o responsável técnico (RT).");
  });

  it("substituto aceita a opção fixa", () => {
    const r = { ...RESPOSTA, odonto: respostaOdonto({ rtSubstituto: "Não tem substituto" }) };
    expect(travas(r)).toEqual([]);
  });
});

describe("odontologia: leitura no painel", () => {
  it("mostra os aparelhos e as perguntas da clínica, sem a seção de serviços", () => {
    const titulos = secoesDaResposta(RESPOSTA, null).map((s) => s.titulo);
    expect(titulos).toContain("Aparelhos");
    expect(titulos).toContain("Como a clínica funciona");
    expect(titulos).toContain("Raio X");
    expect(titulos).not.toContain("Serviços");
  });
});
