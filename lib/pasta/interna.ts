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
  if (r.enviadaEm) return "Liberado para corrigir";
  return r.convite.abertoEm ? "Preenchendo" : "Não abriu";
}

/** Nomes das etapas do formulário, na ordem de `ETAPAS` em `components/pasta/FormularioCliente.tsx`. */
export const NOMES_ETAPAS = ["Cadastro", "Quem atende", "Aparelhos", "Serviços", "Estrutura", "Fotos", "Termos", "Envio"];

/** Onde a cliente parou: só enquanto preenche (depois de enviar, não interessa). */
export function ondeParou(r: Pick<RespostaPasta, "estado" | "etapa" | "convite">): string | null {
  if (r.estado === ENVIADA || !r.convite.abertoEm) return null;
  return NOMES_ETAPAS[r.etapa] ?? NOMES_ETAPAS[0];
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
    abertoEm: r.convite.abertoEm,
    ultimoAcessoEm: r.convite.ultimoAcessoEm,
    parouEm: ondeParou(r),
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
