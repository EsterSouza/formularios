import { lerArquivos } from "./arquivos";
import { gruposDeArquivos, secoesDaResposta } from "./leitura";
import { calcularPendencias } from "./pendencias";
import { ENVIADA, type RespostaPasta } from "./acesso";
import { semVenda } from "./fixo";
import { caminhoDoLink } from "./linkGuardado";
import { bloqueadoAte, dadosDaCompra, edicaoLivreAte, emailDaCliente, lerResposta } from "./visao";
import { ATIVIDADE_ALIMENTACAO } from "./alimentacao";

/** Situação do formulário em palavras, para a lista e a tela da Ester. */
export function situacao(r: Pick<RespostaPasta, "estado" | "travadaEm" | "enviadaEm" | "versaoDados" | "convite">, agora = Date.now()): string {
  if (r.travadaEm) return "Em produção";
  if (r.estado === ENVIADA) return "Enviado";
  if (!r.convite.expiraEm || r.convite.expiraEm.getTime() < agora) return "Link vencido";
  if (r.enviadaEm) return "Liberado para corrigir";
  return abriu(r) ? "Preenchendo" : "Não abriu";
}

/** Abriu o link: a abertura gravada ou, nos links de antes do rastreio, algum rascunho salvo. */
const abriu = (r: Pick<RespostaPasta, "versaoDados" | "convite">) => !!r.convite.abertoEm || r.versaoDados > 0;

/** Último acesso da cliente: a abertura mais recente ou o último rascunho salvo, o que vier depois. */
export function ultimoAcesso(r: Pick<RespostaPasta, "versaoDados" | "atualizadaEm" | "convite">): Date | null {
  const salvo = r.versaoDados > 0 ? r.atualizadaEm : null;
  const aberto = r.convite.ultimoAcessoEm;
  if (!salvo || !aberto) return salvo ?? aberto;
  return salvo > aberto ? salvo : aberto;
}

/** Nomes das etapas do formulário, na ordem de `ETAPAS` em `components/pasta/FormularioCliente.tsx`. */
export const NOMES_ETAPAS = ["Cadastro", "Quem atende", "Aparelhos", "Serviços", "Estrutura", "Fotos", "Termos", "Envio"];

/** Onde a cliente parou: só enquanto preenche (depois de enviar, não interessa). */
export function ondeParou(r: Pick<RespostaPasta, "estado" | "etapa" | "versaoDados" | "convite">): string | null {
  if (r.estado === ENVIADA || !abriu(r)) return null;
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
    ultimoAcessoEm: ultimoAcesso(r),
    parouEm: ondeParou(r),
    // Link fixo sem venda ligada: a produção espera a Ester confirmar o pagamento.
    semVenda: semVenda(r),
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
    link: caminhoDoLink(r.convite, "/pasta/"),
    /** Lista de onde a ficha veio: a pasta de alimentação é da Ana, com lista própria (PV-045). */
    lista: (resposta as { cad?: { ativ?: unknown } }).cad?.ativ === ATIVIDADE_ALIMENTACAO ? "/formularios/pasta-alimentacao" : "/formularios/pasta",
    aceiteEm: r.aceiteEm,
    aceiteNome: r.aceiteNome,
    livreAte: edicaoLivreAte(r),
    bloqueadoAte: bloqueadoAte(r),
    secoes: secoesDaResposta(resposta, r.convite.produto, emailDaCliente(r)),
    arquivos: gruposDeArquivos(arquivos, resposta),
    pendencias: calcularPendencias(resposta, arquivos, dadosDaCompra(r)),
  };
}
