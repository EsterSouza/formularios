import { lerArquivos } from "./arquivos";
import { gruposDeArquivos, secoesDaResposta } from "./leitura";
import { calcularPendencias } from "./pendencias";
import { ENVIADA, type RespostaPasta } from "./acesso";
import { bloqueadoAte, dadosDaCompra, edicaoLivreAte, emailDaCliente, lerResposta } from "./visao";

/** Situação do formulário em palavras, para a lista e a tela da Ester. */
export function situacao(r: Pick<RespostaPasta, "estado" | "travadaEm" | "enviadaEm" | "convite">, agora = Date.now()): string {
  if (r.travadaEm) return "Em produção";
  if (r.estado === ENVIADA) return "Enviado";
  if (!r.convite.expiraEm || r.convite.expiraEm.getTime() < agora) return "Link vencido";
  return r.enviadaEm ? "Liberado para corrigir" : "Preenchendo";
}

/** Linha da lista: nada da resposta, só o que identifica e a situação. */
export function itemDaLista(r: RespostaPasta) {
  return {
    id: r.id,
    nome: r.convite.nome,
    email: emailDaCliente(r),
    versao: r.convite.produto,
    situacao: situacao(r),
    criadoEm: r.criadaEm,
    atualizadoEm: r.atualizadaEm,
    enviadoEm: r.enviadaEm,
  };
}

/**
 * Tudo para a Ester ler o formulário: respostas por etapa, arquivos (sem a referência do Storage;
 * abrem pela rota de arquivo), pendências com os avisos internos. O CPF inteiro não vem aqui: só
 * pela rota própria, a cada leitura.
 */
export function visaoInterna(r: RespostaPasta) {
  const resposta = lerResposta(r.dados);
  const arquivos = lerArquivos(r.arquivos);
  return {
    ...itemDaLista(r),
    estado: r.estado,
    travado: !!r.travadaEm,
    cpfMascara: r.convite.cpfMascara,
    temCpf: !!r.convite.cpfCifrado,
    expiraEm: r.convite.expiraEm,
    aceiteEm: r.aceiteEm,
    aceiteNome: r.aceiteNome,
    livreAte: edicaoLivreAte(r),
    bloqueadoAte: bloqueadoAte(r),
    secoes: secoesDaResposta(resposta, r.convite.produto),
    arquivos: gruposDeArquivos(arquivos, resposta),
    pendencias: calcularPendencias(resposta, arquivos, dadosDaCompra(r)),
  };
}
