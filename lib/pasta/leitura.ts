/**
 * Leitura do formulário para a Ester (painel /formularios). Transforma a
 * resposta crua da cliente em seções com rótulo e valor, na ordem das etapas.
 * Tolera rascunho antigo ou incompleto: campo que falta só não aparece.
 */

import { versaoDosTermos } from "./termos";
import { ondeViuEmTexto } from "../ondeViu";
import { pedeEntrega, versaoEscolhida } from "./pendencias";
import type { ArquivosFormulario } from "./arquivos";
import { cnpjValido } from "./opcoes";
import { ARQUIVOS_ILPI, ATIVIDADE_ILPI, secoesDaIlpi } from "./ilpi";
import { ARQUIVOS_ALIMENTACAO, ATIVIDADE_ALIMENTACAO, secoesDaAlimentacao } from "./alimentacao";
import { ARQUIVOS_ODONTO, ATIVIDADE_ODONTO, secoesDaOdonto } from "./odontologia";

type Obj = Record<string, unknown>;
export type Linha = [rotulo: string, valor: string];
export type Secao = { titulo: string; linhas: Linha[] };
export type GrupoDeArquivos = { chave: string; titulo: string; arquivos: Array<{ indice: number; nome: string; tipo: string; tamanho: number; em: string }> };

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.map(txt).filter(Boolean) : []);
const junta = (...partes: string[]) => partes.filter(Boolean).join(" · ");
const ouOutra = (valor: string, outra: string) => (valor === "Outra" || valor === "Outro" ? outra || valor : valor);

function linhas(pares: Array<[string, string | false | null | undefined]>): Linha[] {
  return pares.filter((p): p is Linha => typeof p[1] === "string" && p[1].trim() !== "");
}

/** Empresa terceirizada. "Não tenho essa informação" pode valer só para o CNPJ: o nome digitado aparece. */
function empresa(nome: string, cnpj: string, naoTem: boolean): string {
  if (!naoTem) return junta(nome, cnpj);
  const valido = cnpjValido(cnpj) ? cnpj : "";
  return nome || valido ? junta(nome, valido || "CNPJ: não tem a informação") : "Não tem a informação";
}

function pessoa(p: Obj): string {
  const prof = ouOutra(txt(p.prof), txt(p.profOutra));
  const registro = p.nsNum ? "registro: não tem a informação" : txt(p.num) ? `registro ${txt(p.uf)} ${txt(p.num)}`.replace(/\s+/g, " ") : "";
  const vinculo = txt(p.vinc) === "PJ" ? `PJ${p.nsCnpj ? " (CNPJ: não tem a informação)" : txt(p.cnpj) ? ` (CNPJ ${txt(p.cnpj)})` : ""}` : txt(p.vinc);
  // ILPI (04/12): cargo na casa, carga horária e turno, para o plano de trabalho e as escalas.
  return junta(txt(p.cargo), prof, registro, vinculo, txt(p.carga), txt(p.turno));
}

/** `emailDaCompra`: o e-mail que vale para "usar o mesmo e-mail" (o da compra ou o comercial digitado). */
export function secoesDaResposta(resposta: Obj, versaoDaCompra: string | null, emailDaCompra: string | null = null): Secao[] {
  const cad = obj(resposta.cad);
  // Sem CNPJ, vale o que a cliente digitou, não uma busca feita antes.
  const rf = cad.semCnpj ? {} : obj(cad.rf);
  const eu = obj(resposta.eu);
  const est = obj(resposta.est);
  const entrega = obj(resposta.entrega);
  const aparelhos = lista(resposta.aparelhos);
  const papel = txt(resposta.papel);
  const equipe = papel === "sozinha" ? [] : lista(resposta.equipe);
  const versao = versaoEscolhida(txt(cad.versao), versaoDaCompra);
  const sozinha = papel === "sozinha";
  const nomeDe = (k: string) => (k === "eu" ? (papel === "admin" ? "" : txt(eu.nome)) : txt(equipe[Number(k.slice(1))]?.nome));
  const ilpi = txt(cad.ativ) === ATIVIDADE_ILPI;
  const alim = txt(cad.ativ) === ATIVIDADE_ALIMENTACAO;
  const odonto = txt(cad.ativ) === ATIVIDADE_ODONTO;

  const secoes: Secao[] = [
    {
      titulo: "Cadastro",
      linhas: linhas([
        ["E-mail comercial (a compra veio sem)", txt(cad.email)],
        ["Telefone", alim ? "" : txt(cad.telefone)],
        ["E-mail", alim ? "" : cad.mesmoEmail === true ? emailDaCompra || "o mesmo da compra" : txt(cad.emailDoc)],
        ["CNPJ", cad.semCnpj ? "Ainda não tem CNPJ" : txt(cad.cnpj)],
        ["Razão social", txt(rf.razao)],
        ["Nome fantasia", txt(rf.fantasia) || txt(cad.fantasia)],
        ["Endereço", txt(rf.end) || txt(cad.endereco)],
        ["CNAE", txt(rf.cnae)],
        ["Sócios", txt(rf.socios)],
        ["Situação na Receita", txt(rf.situacao)],
        ["Dados da Receita conferem?", txt(cad.confere) === "nao" ? `Não: ${txt(cad.difer)}` : txt(cad.confere) === "sim" ? "Sim" : ""],
        ["Atividade", ouOutra(txt(cad.ativ), txt(cad.ativOutra))],
        ["Situação do espaço", txt(cad.func) === "sim" ? "Já atende" : txt(cad.func) === "obra" ? "Em obra ou vai abrir" : txt(cad.func)],
        ["Horário", txt(cad.horario)],
        ["CPF da compra confere?", txt(cad.cpfConfere) === "sim" ? "Sim" : txt(cad.cpfConfere) === "nao" ? "Não, a cliente diz que não é o dela" : ""],
        ["Versão da pasta", versao],
        ["Onde viu a gente pela primeira vez", ondeViuEmTexto(resposta) ?? ""],
        ["Entrega da pasta", pedeEntrega(versao) ? (entrega.mesmo ? "No endereço do estabelecimento" : txt(entrega.endereco)) : ""],
      ]),
    },
    {
      titulo: "Quem atende",
      linhas: linhas([
        ["Quem atende", sozinha ? "Só a responsável" : txt(resposta.papel)],
        ["Responsável", papel === "admin" ? "" : junta(txt(eu.nome), pessoa(eu))],
        ...equipe.map((p, i): [string, string] => [`Equipe ${i + 1}`, junta(txt(p.nome), pessoa(p))]),
      ]),
    },
    ...(ilpi ? secoesDaIlpi(obj(resposta.ilpi)) : []),
    ...(alim ? secoesDaAlimentacao(obj(resposta.alim)) : []),
    ...(odonto ? secoesDaOdonto(obj(resposta.odonto)) : []),
    {
      titulo: "Aparelhos",
      linhas: resposta.semAparelhos
        ? [["Aparelhos", "Não usa aparelhos"]]
        : linhas(
            aparelhos.map((a, i): [string, string] => [
              `Aparelho ${i + 1}`,
              junta(
                txt(a.nome),
                txt(a.marca),
                txt(a.reg) && `registro ${txt(a.reg)}`,
                txt(a.empresa),
                txt(a.situacao),
                a.sel ? "escolhido na lista da Anvisa" : "digitado pela cliente",
                txt(a.posse) === "Alugado" ? `alugado de ${a.nsLoc && !txt(a.loc) ? "(não tem a informação)" : junta(txt(a.loc), txt(a.locCnpj))}` : !txt(a.reg) && a.naoTem ? "ainda não tem" : "próprio"
              ),
            ])
          ),
    },
    {
      titulo: "Serviços",
      linhas: linhas([
        ...lista(resposta.servicos)
          .filter((s) => txt(s.proc))
          .map((s): [string, string] => [
            txt(s.proc),
            junta(
              textos(s.area).join(", "),
              txt(s.regioes),
              textos(s.vias).map((v) => ouOutra(v, txt(s.viaOutra))).join(", "),
              txt(s.prod),
              txt(aparelhos.find((a) => txt(a.id) === txt(s.ap))?.nome),
              sozinha ? txt(eu.nome) : textos(s.quem).map(nomeDe).filter(Boolean).join(", ")
            ),
          ]),
        ["Serviços que pretende oferecer", txt(resposta.futuros)],
      ]),
    },
  ];
  // ILPI e alimentação não têm as etapas de aparelhos e serviços: as perguntas delas ficam no lugar.
  if (ilpi || alim) secoes.splice(secoes.findIndex((s) => s.titulo === "Aparelhos"), 2);
  // Odontologia (07/12): os aparelhos ficam; os serviços viram as perguntas da clínica.
  if (odonto) secoes.splice(secoes.findIndex((s) => s.titulo === "Serviços"), 1);
  secoes.push(
    {
      titulo: "Estrutura",
      linhas: linhas([
        ["Ambientes", textos(est.amb).join(", ")],
        ["Salas de atendimento", txt(est.salas)],
        ["Descrição da cliente", txt(est.livre)],
        ["DML", junta(txt(est.dml), txt(est.dmlOnde))],
        ["Resíduos até a coleta", ouOutra(txt(est.res), txt(est.resOutro))],
        ["Empresa de coleta", empresa(txt(est.coleta), txt(est.coletaCnpj), est.nsColeta === true)],
        ["Materiais que entram na pele", txt(est.ester)],
        ["Geladeira para produtos", junta(txt(est.refri), txt(est.refriO))],
        ...lista(resposta.terc)
          .filter((t) => txt(t.serv))
          .map((t): [string, string] => [txt(t.serv), empresa(txt(t.nome), txt(t.cnpj), t.ns === true)]),
      ]),
    },
    {
      titulo: "Termos",
      linhas: linhas([
        ["Aceitou os termos", resposta.termos ? `Sim, versão ${versaoDosTermos(resposta)}` : "Não"],
        ["Sem logo", resposta.semLogo ? "Não tem logo" : ""],
        ["Uso das informações", txt(resposta.autoriza)],
        ["Observações da cliente", txt(resposta.adicionais)],
      ]),
    }
  );
  return secoes.filter((s) => s.linhas.length);
}

const TITULOS: Record<string, string> = {
  espaco: "Fotos do espaço",
  fachada: "Fachada",
  recepcao: "Recepção",
  salas: "Salas",
  banheiro: "Banheiro",
  dml: "DML",
  abrigo: "Abrigo de resíduos",
  refri: "Geladeira",
  projeto: "Projeto",
  obra: "Fotos da obra",
  logo: "Logo",
  rubrica: "Assinatura",
  termos: "Termos da própria cliente",
  ...ARQUIVOS_ILPI,
  ilpiPlanta: "Planta da casa",
  ilpiEquipe: "Lista da equipe",
  ilpiCronograma: "Cronograma de atividades",
  ...ARQUIVOS_ALIMENTACAO,
  ...ARQUIVOS_ODONTO,
  alimEquipe: "Lista da equipe",
};

export function gruposDeArquivos(arquivos: ArquivosFormulario, resposta: Obj): GrupoDeArquivos[] {
  const aparelhos = lista(resposta.aparelhos);
  return Object.entries(arquivos)
    .filter(([, l]) => l.length)
    .map(([chave, l]) => ({
      chave,
      titulo: TITULOS[chave] ?? `Etiqueta: ${txt(aparelhos.find((a) => `et${txt(a.id)}` === chave)?.nome) || "aparelho"}`,
      arquivos: l.map(({ nome, tipo, tamanho, em }, indice) => ({ indice, nome, tipo, tamanho, em })),
    }));
}
