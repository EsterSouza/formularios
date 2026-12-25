/**
 * O que falta na resposta da cliente.
 *
 * Desde 03/12, tudo o que falta trava o envio: a pendência é da cliente, não da
 * Ester. Onde a cliente pode não saber (CNPJ de parceira ou de terceirizado,
 * número do conselho de alguém da equipe, empresa da coleta, empresa que aluga o
 * aparelho), ela marca "Não tenho essa informação" e o envio passa; a Ester recebe
 * o aviso interno.
 *
 * `interno` marca o aviso que é só para a Ester e não aparece para a cliente.
 * `etapa` é a posição da etapa na tela (0 = Cadastro), para a cliente ir direto.
 */

import type { ArquivosFormulario } from "./arquivos";
import {
  ATIVIDADE_EMBELEZAMENTO,
  CONSELHO,
  SERVICOS_SAUDE,
  TERCEIRIZADOS_FIXOS,
  cnpjValido,
  servicoVago,
  versaoDaCompra,
} from "./opcoes";
import { ATIVIDADE_ILPI, faltasDaIlpi } from "./ilpi";
import { ATIVIDADE_ALIMENTACAO, faltasDaAlimentacao } from "./alimentacao";
import { ATIVIDADE_ODONTO, PERGUNTAS_ODONTO, faltasDaOdonto } from "./odontologia";
import { campoIlpiVisivel } from "./ilpi";

export interface Pendencia {
  texto: string;
  bloqueia: boolean;
  interno?: boolean;
  etapa?: number;
}

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const sim = (v: unknown) => v === true;

/** A versão que vale: a que a cliente marcou ou, sem marcação, a que veio da compra. */
export const versaoEscolhida = (marcada: unknown, daCompra?: string | null) =>
  (typeof marcada === "string" && marcada.trim()) || versaoDaCompra(daCompra);

/** Pasta que vai para a gráfica: a versão cita colorida ou preto e branco (copiada de
 * `lib/contagem-paginas.ts` do PastaVISA). */
export function pastaImpressa(versao: string | null | undefined): boolean {
  return /colorid|preto/i.test(versao || "");
}

/** Só a pasta impressa vai pelo correio e pede o endereço de entrega. */
export const pedeEntrega = (versao: string) => pastaImpressa(versao);

/** Posição de cada etapa na tela. */
const E = { cad: 0, eq: 1, ap: 2, sv: 3, es: 4, ft: 5, tm: 6 } as const;

/** Vias que não pedem conferência do ozônio. */
const VIAS_OZONIO_SEM_ALERTA = new Set(["Não se aplica", "Tópica"]);
const PROFISSOES_SEM_COMPETENCIA = new Set(["Esteticista", "Outra", ""]);
/** Os dados da Receita são deste CNPJ? Busca antiga não guardava o número: aí basta ele existir. */
const receitaDoCnpj = (cad: Obj) => {
  const buscado = txt(obj(cad.rf).cnpj);
  return buscado ? buscado === txt(cad.cnpj).replace(/\D/g, "") : cnpjValido(txt(cad.cnpj));
};
const minusculaInicial = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * `compra` é o que veio da venda: a versão (a cliente confirma ou escolhe no Cadastro; pasta
 * impressa pede o endereço de entrega) e se há CPF (a cliente confere a máscara).
 */
export type DadosDaCompra = { versao?: string | null; temCpf?: boolean; temEmail?: boolean };

/** E-mail com cara de e-mail (o envio de verdade confere o resto). */
export const emailValido = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

export function calcularPendencias(respostaBruta: unknown, arquivos: ArquivosFormulario, compra: DadosDaCompra = {}): Pendencia[] {
  const versao = compra.versao;
  const r = obj(respostaBruta);
  const cad = obj(r.cad);
  const est = obj(r.est);
  const eu = obj(r.eu);
  // Quem trabalha sozinha não vê a equipe na tela: cadastro antigo dela não conta nem trava.
  const equipe = txt(r.papel) === "sozinha" ? [] : lista(r.equipe);
  const aparelhos = lista(r.aparelhos);
  const servicos = lista(r.servicos);
  const papel = txt(r.papel);
  const sozinha = papel === "sozinha";
  const obra = txt(cad.func) === "obra";
  const embel = txt(cad.ativ) === ATIVIDADE_EMBELEZAMENTO;
  const ilpi = txt(cad.ativ) === ATIVIDADE_ILPI;
  // Serviço de alimentação (PV-045, 05/12): como a ILPI, troca aparelhos e serviços por perguntas próprias.
  const alim = txt(cad.ativ) === ATIVIDADE_ALIMENTACAO;
  // Odontologia (PV-052, 07/12): as perguntas da clínica ficam no lugar dos serviços; aparelhos continuam.
  const odonto = txt(cad.ativ) === ATIVIDADE_ODONTO;
  /** Coleta de resíduos sem empresa obrigatória: salão e alimentação (lixo comum, coleta da prefeitura). */
  const coletaLivre = embel || alim;

  const out: Pendencia[] = [];
  /** O que a cliente precisa completar para enviar. */
  const falta = (texto: string, etapa: number) => out.push({ texto, bloqueia: true, etapa });
  /** Aviso só para a Ester; não trava. */
  const aviso = (texto: string) => out.push({ texto: `Aviso interno: ${texto}`, bloqueia: false, interno: true });
  const temArquivo = (chave: string) => (arquivos[chave]?.length ?? 0) > 0;
  /** CNPJ inválido ou vazio, sem a marca de "não tenho". */
  const conferirCnpj = (cnpj: string, naoSabe: boolean, deQuem: string, etapa: number) => {
    if (cnpjValido(cnpj)) return;
    // Marcou "Não tenho": o campo some da tela, então o que ficou digitado nele não pode travar.
    if (naoSabe) aviso(`a cliente não tem o CNPJ ${deQuem}.`);
    else if (cnpj) falta(`Confira o CNPJ ${deQuem}. Esse número não existe.`, etapa);
    else falta(`Falta o CNPJ ${deQuem}.`, etapa);
  };

  // Cadastro
  if (sim(cad.semCnpj)) {
    if (!txt(cad.fantasia)) falta("Falta o nome do negócio.", E.cad);
    if (!txt(cad.endereco)) falta("Falta o endereço completo.", E.cad);
    aviso("a cliente ainda não tem CNPJ. Ver a situação cadastral no planejamento.");
  } else if (!cad.rf || !receitaDoCnpj(cad)) {
    falta("Falta buscar o CNPJ na Receita Federal.", E.cad);
  } else {
    const situacao = txt(obj(cad.rf).situacao);
    if (situacao && situacao.toUpperCase() !== "ATIVA") aviso(`CNPJ com situação ${situacao.toLowerCase()} na Receita Federal.`);
    if (!txt(cad.confere)) falta("Falta confirmar os dados da Receita Federal.", E.cad);
    if (txt(cad.confere) === "nao") {
      if (!txt(cad.difer)) falta("Falta dizer o que está diferente nos dados da Receita Federal.", E.cad);
      else aviso(`dados diferentes da Receita Federal: ${txt(cad.difer).replace(/\.+$/, "")}.`);
    }
  }
  if (!txt(cad.ativ)) falta("Falta a atividade do negócio.", E.cad);
  else if (txt(cad.ativ) === "Outra" && !txt(cad.ativOutra)) falta("Falta escrever qual é a atividade.", E.cad);
  if (!txt(cad.func)) falta("Falta dizer se o espaço já funciona ou está em obra.", E.cad);
  else if (!obra && !txt(cad.horario)) falta("Falta o horário de funcionamento.", E.cad);
  // Compra sem e-mail (link direto do banco): a cliente informa o e-mail comercial.
  if (compra.temEmail === false) {
    if (!txt(cad.email)) falta("Falta o e-mail comercial.", E.cad);
    else if (!emailValido(txt(cad.email))) falta("Confira o e-mail comercial.", E.cad);
  }
  // Telefone e e-mail que vão nos documentos (17/12/2026). Alimentação pede o telefone nas perguntas dela.
  if (!alim) {
    const tel = txt(cad.telefone).replace(/\D/g, "");
    if (!tel) falta("Falta o telefone comercial.", E.cad);
    else if (tel.length < 10) falta("Confira o telefone comercial. Digite com o DDD.", E.cad);
    if (!sim(cad.mesmoEmail)) {
      if (!txt(cad.emailDoc)) falta("Falta o e-mail que vai nos documentos.", E.cad);
      else if (!emailValido(txt(cad.emailDoc))) falta("Confira o e-mail que vai nos documentos.", E.cad);
    }
  }
  // Quem enviou antes de a pergunta existir (25/12/2026) não tem a chave e não fica devendo.
  if (cad.ondeViu !== undefined) {
    if (!txt(cad.ondeViu)) falta("Falta dizer onde você viu a gente pela primeira vez.", E.cad);
    else if (txt(cad.ondeViu) === "Outro" && !txt(cad.ondeViuOutro)) falta("Falta escrever onde você viu a gente pela primeira vez.", E.cad);
  }
  // Compra sem CPF: a cliente informa (vai cifrado para o convite, nunca para a resposta).
  if (compra.temCpf === false) falta("Falta o CPF de quem comprou.", E.cad);
  if (compra.temCpf) {
    if (!txt(cad.cpfConfere)) falta("Falta conferir o CPF da compra.", E.cad);
    else if (txt(cad.cpfConfere) === "nao") aviso("a cliente diz que o CPF da compra não é dela.");
  }
  const versaoPasta = versaoEscolhida(cad.versao, versao);
  if (!versaoPasta) falta("Falta escolher a versão da pasta que você comprou.", E.cad);
  else if (pedeEntrega(versaoPasta)) {
    const ent = obj(r.entrega);
    if (!sim(ent.mesmo) && !txt(ent.endereco)) falta("Falta o endereço para receber a pasta.", E.cad);
  }

  // Quem atende
  if (!papel) falta("Falta escolher quem atende.", E.eq);
  if (papel && papel !== "admin") {
    if (!txt(eu.nome)) falta("Falta o seu nome completo.", E.eq);
    if (!txt(eu.prof)) falta("Falta a sua profissão.", E.eq);
    else if (txt(eu.prof) === "Outra" && !txt(eu.profOutra)) falta("Falta escrever qual é a sua profissão.", E.eq);
    else if (CONSELHO[txt(eu.prof)] && (!txt(eu.num) || !txt(eu.uf))) falta(`Falta o número e a UF do seu ${CONSELHO[txt(eu.prof)]}.`, E.eq);
  }
  // ILPI (04/12): a lista da equipe em arquivo dispensa o cadastro de uma por uma.
  const listaDaEquipe = (ilpi && temArquivo("ilpiEquipe")) || (alim && temArquivo("alimEquipe"));
  if ((papel === "equipe" || papel === "admin") && !listaDaEquipe && !equipe.some((p) => txt(p.nome))) {
    falta(ilpi ? "Falta cadastrar a equipe da casa." : alim ? "Falta cadastrar a equipe do negócio." : "Falta cadastrar quem atende.", E.eq);
  }
  (listaDaEquipe ? [] : equipe).forEach((p, i) => {
    const nome = txt(p.nome);
    const de = nome ? ` de "${nome}"` : ` da pessoa ${i + 1}`;
    if (!nome) falta(`Falta o nome da pessoa ${i + 1} da equipe.`, E.eq);
    if (!txt(p.vinc)) falta(`Falta o vínculo${de}.`, E.eq);
    if (txt(p.vinc) === "PJ") conferirCnpj(txt(p.cnpj), sim(p.nsCnpj), nome ? `da parceira "${nome}"` : `da parceira ${i + 1}`, E.eq);
    const prof = txt(p.prof);
    if (!prof) falta(`Falta a profissão${de}.`, E.eq);
    else if (prof === "Outra" && !txt(p.profOutra)) falta(`Falta escrever qual é a profissão${de}.`, E.eq);
    else if (CONSELHO[prof] && (!txt(p.num) || !txt(p.uf))) {
      if (sim(p.nsNum)) aviso(`a cliente não tem o número do ${CONSELHO[prof]}${de}.`);
      else falta(`Falta o número e a UF do ${CONSELHO[prof]}${de}.`, E.eq);
    }
    // ILPI (04/12): carga horária e turno de cada pessoa montam o plano de trabalho e as escalas.
    if (ilpi) {
      if (!txt(p.carga)) falta(`Falta a carga horária${de}.`, E.eq);
      if (!txt(p.turno)) falta(`Falta o turno ou a escala${de}.`, E.eq);
    }
  });

  // ILPI (04/12): no lugar de aparelhos e serviços, as perguntas da casa.
  if (ilpi) faltasDaIlpi(obj(r.ilpi), temArquivo).forEach((f) => falta(f.texto, E[f.etapa]));
  if (alim) faltasDaAlimentacao(obj(r.alim), temArquivo).forEach((f) => falta(f.texto, E[f.etapa]));
  if (odonto) {
    const dados = obj(r.odonto);
    faltasDaOdonto(dados, temArquivo).forEach((f) => falta(f.texto, E[f.etapa]));
    // RT, substituto e supervisor guardam o nome: se a pessoa saiu da equipe, a cliente escolhe de novo.
    const nomes = [papel === "admin" ? "" : txt(eu.nome), ...equipe.map((p) => txt(p.nome))].filter(Boolean);
    for (const c of PERGUNTAS_ODONTO.sv.flatMap((b) => b.campos)) {
      if (!c.daEquipe || !campoIlpiVisivel(c, dados)) continue;
      const v = dados[c.id];
      const escolhidos = Array.isArray(v) ? v.map(String) : txt(v) ? [txt(v)] : [];
      if (escolhidos.some((x) => !nomes.includes(x) && !(c.opcoes ?? []).includes(x))) falta(`Escolha de novo: ${c.rotulo.replace(/[?:.]$/, "")}.`, E.sv);
    }
  }
  // Aparelhos: cadastrar ou dizer que não usa (03/12).
  if (!ilpi && !alim) {
  if (!aparelhos.length && !sim(r.semAparelhos)) falta("Falta cadastrar os aparelhos ou marcar que não usa.", E.ap);
  aparelhos.forEach((a, i) => {
    const nome = txt(a.nome) || txt(a.reg) || `Aparelho ${i + 1}`;
    // O nome é sempre obrigatório, mesmo com foto ou registro: é por ele que a cliente acha o aparelho nos serviços (22/12).
    if (!txt(a.nome)) falta(`Falta o nome do aparelho ${i + 1}.`, E.ap);
    // Sem registro, a foto da etiqueta é obrigatória, menos para quem ainda vai comprar o aparelho (22/12).
    if (!txt(a.reg)) {
      if (sim(a.naoTem)) aviso(`a cliente ainda não tem o aparelho "${nome}". Pedir marca, modelo e registro quando comprar.`);
      else if (!temArquivo(`et${txt(a.id)}`)) falta(`Falta a foto da etiqueta do aparelho "${nome}".`, E.ap);
    }
    if (txt(a.posse) === "Alugado" && !txt(a.loc)) {
      if (sim(a.nsLoc)) aviso(`a cliente não sabe a empresa que aluga o aparelho "${nome}".`);
      else falta(`Falta a empresa que aluga o aparelho "${nome}".`, E.ap);
    }
    if (!odonto && !servicos.some((s) => txt(s.ap) && txt(s.ap) === txt(a.id))) {
      falta(`Falta escolher em qual serviço você usa o aparelho "${nome}".`, E.sv);
    }
  });

  // Serviços (na odontologia, os procedimentos são marcados nas perguntas da clínica)
  if (!odonto && !servicos.some((s) => txt(s.proc))) falta("Falta cadastrar pelo menos um serviço.", E.sv);
  (odonto ? [] : servicos).forEach((s, i) => {
    const proc = txt(s.proc);
    if (!proc) {
      falta(`Falta o nome do serviço ${i + 1}.`, E.sv);
      return;
    }
    const vago = servicoVago(proc);
    if (vago) falta(`"${proc}" é muito geral. ${vago}`, E.sv);
    if (embel && SERVICOS_SAUDE.has(proc)) aviso(`salão de embelezamento com serviço de saúde ("${proc}"). Conferir a atividade.`);
    const vias = strs(s.vias);
    if (/oz[oô]n/i.test(proc) && vias.some((v) => !VIAS_OZONIO_SEM_ALERTA.has(v))) {
      aviso(`ozônio por via ${vias.join(", ").toLowerCase()}. Conferir com a Nota Técnica Anvisa nº 41/2026.`);
    }
    if (!sozinha) {
      // Só conta quem ainda atende: pessoa removida ou administradora não faz o serviço.
      const quem = strs(s.quem).filter((k) => (k === "eu" ? papel !== "admin" : !!equipe[Number(k.slice(1))]));
      if (!quem.length) falta(`Falta dizer quem faz "${proc}".`, E.sv);
      quem.forEach((k) => {
        const p = k === "eu" ? eu : equipe[Number(k.slice(1))];
        if (p && SERVICOS_SAUDE.has(proc) && PROFISSOES_SEM_COMPETENCIA.has(txt(p.prof))) {
          aviso(`"${proc}" feito por ${txt(p.nome) || "pessoa sem nome"}, ${(txt(p.prof) === "Outra" && txt(p.profOutra)) || txt(p.prof) || "sem profissão"}. Conferir a competência.`);
        }
      });
    }
  });

  }

  // Seu espaço
  const amb = strs(est.amb);
  if (!amb.length) falta("Falta marcar os ambientes do espaço.", E.es);
  if (amb.includes("Sala de atendimento") && !txt(est.salas)) falta("Falta o número de salas de atendimento.", E.es);
  if (!txt(est.dml)) falta("Falta responder sobre o depósito de material de limpeza (DML).", E.es);
  else if (txt(est.dml) === "Não tem" && !txt(est.dmlOnde)) falta("Falta dizer onde ficam os produtos de limpeza.", E.es);
  if (!txt(est.res)) falta("Falta dizer onde ficam os resíduos até a coleta.", E.es);
  else if (txt(est.res) === "Outro" && !txt(est.resOutro)) falta("Falta descrever onde ficam os resíduos até a coleta.", E.es);
  // Coleta: obrigatória fora do embelezamento e da alimentação; nesses, só se começou a preencher.
  const coleta = txt(est.coleta);
  const coletaCnpj = txt(est.coletaCnpj);
  if (!coletaLivre || coleta || coletaCnpj) {
    if (sim(est.nsColeta) && !coleta) aviso("a cliente não tem a empresa da coleta de resíduos.");
    else {
      if (!coleta) falta("Falta o nome da empresa da coleta de resíduos.", E.es);
      conferirCnpj(coletaCnpj, sim(est.nsColeta), "da empresa da coleta de resíduos", E.es);
    }
  }
  if (!embel && !alim && !odonto) {
    if (!txt(est.ester)) falta("Falta responder sobre os materiais que entram na pele.", E.es);
    if (!txt(est.refri)) falta(ilpi ? "Falta responder se tem geladeira só para medicamentos." : "Falta responder se tem geladeira ou frigobar para produtos.", E.es);
    else if (txt(est.refri) === "Sim" && !txt(est.refriO)) falta("Falta dizer o que fica na geladeira.", E.es);
  }

  // Terceirizados: nome e CNPJ, ou "Não tenho essa informação" (03/12).
  const terc = lista(r.terc);
  TERCEIRIZADOS_FIXOS.forEach((serv) => {
    if (!terc.some((t) => txt(t.serv) === serv)) falta(`Falta a empresa de ${minusculaInicial(serv)}.`, E.es);
  });
  terc.forEach((t, i) => {
    const serv = txt(t.serv);
    if (!serv) {
      falta(`Falta escolher o serviço terceirizado ${i + 1}.`, E.es);
      return;
    }
    const de = `de ${minusculaInicial(serv)}`;
    if (sim(t.ns) && !txt(t.nome)) {
      aviso(`a cliente não tem a empresa ${de}.`);
      return;
    }
    if (!txt(t.nome)) falta(`Falta o nome da empresa ${de}.`, E.es);
    conferirCnpj(txt(t.cnpj), sim(t.ns), `da empresa ${de}`, E.es);
  });

  // Fotos
  if (obra) {
    if (!temArquivo("projeto")) falta("Falta o projeto arquitetônico ou 3D.", E.ft);
  } else {
    // Fotos num campo só (03/12); rascunho antigo pode ter fotos nas chaves por ambiente.
    const ANTIGAS = ["salas", "banheiro", "dml", "abrigo", "fachada", "recepcao", "refri"];
    if (!temArquivo("espaco") && !ANTIGAS.some(temArquivo)) falta("Faltam as fotos do espaço.", E.ft);
  }
  if (!temArquivo("logo")) {
    if (sim(r.semLogo)) aviso("a cliente ainda não tem logo. Combinar no planejamento.");
    else falta("Falta a logo ou marcar que ainda não tem.", E.ft);
  }

  // Termos: a assinatura é o aceite (03/12).
  if (!temArquivo("rubrica")) falta("Falta assinar os termos de contratação.", E.tm);
  else if (!sim(r.termos)) falta("Falta aceitar os termos de contratação.", E.tm);
  if (!txt(r.autoriza)) falta("Falta responder à autorização de uso institucional.", E.tm);

  return out;
}

export const bloqueios = (pendencias: Pendencia[]) => pendencias.filter((p) => p.bloqueia);
export const paraCliente = (pendencias: Pendencia[]) => pendencias.filter((p) => !p.interno);
