import { lerArquivos, type ArquivosFormulario } from "./arquivos";
import { PASTA, PASTA_ALIMENTACAO, type RespostaPasta } from "./acesso";
import { ATIVIDADE_ALIMENTACAO } from "./alimentacao";
import { gruposDeArquivos, secoesDaResposta } from "./leitura";
import type { Pendencia } from "./pendencias";
import { emailDaCliente, lerResposta } from "./visao";

/**
 * A resposta já legível, como o painel mostra (PV-038, 04/12/2026): o PastaVISA monta com ela o
 * PDF que vai para o planejamento, sem precisar conhecer as perguntas deste formulário.
 * `arquivos` dá o título de cada campo de arquivo ("logo" → "Logo").
 */
export function leituraDaPasta(dados: Record<string, unknown>, arquivos: ArquivosFormulario, versaoDaCompra: string | null, emailDaCompra: string | null = null) {
  return {
    secoes: secoesDaResposta(dados, versaoDaCompra, emailDaCompra),
    arquivos: Object.fromEntries(gruposDeArquivos(arquivos, dados).map((g) => [g.chave, g.titulo])),
  };
}

/** Pasta de alimentação (PV-045) chega aos outros sistemas com o nome dela, para não misturar. */
export function formularioDaPasta(dados: Record<string, unknown>): string {
  return (dados.cad as { ativ?: unknown } | undefined)?.ativ === ATIVIDADE_ALIMENTACAO ? PASTA_ALIMENTACAO : PASTA;
}

/**
 * O que o PastaVISA recebe quando a pasta é enviada (contrato de
 * `POST {PASTAVISA_URL}/api/integracao/formularios`, 03/12/2026). Nunca leva o CPF (nem máscara,
 * HMAC ou cifrado) nem o token. A `ref` dos arquivos vai porque o PastaVISA lê do mesmo Storage,
 * na forma do driver ativo (`supabase://<bucket>/...` ou `s3://<bucket>/...`, ver
 * `lib/armazenamento.ts`); ele só aceita ref com o segmento `formularios/`.
 */
export function payloadDaPasta(r: RespostaPasta, pendencias: Pendencia[], enviadaEm: Date) {
  const arquivos = lerArquivos(r.arquivos);
  const dados = lerResposta(r.dados);
  return {
    origemId: r.id,
    formulario: formularioDaPasta(dados),
    enviadaEm: enviadaEm.toISOString(),
    compra: { nome: r.convite.nome, email: emailDaCliente(r), versao: r.convite.produto, vendaId: r.convite.refExterna },
    dados,
    leitura: leituraDaPasta(dados, arquivos, r.convite.produto, emailDaCliente(r)),
    arquivos: Object.fromEntries(
      Object.entries(arquivos).map(([chave, lista]) => [chave, lista.map(({ nome, tipo, tamanho, ref }) => ({ nome, tipo, tamanho, ref }))])
    ),
    pendencias,
    aceiteEm: r.aceiteEm?.toISOString() ?? null,
    aceiteNome: r.aceiteNome,
  };
}
