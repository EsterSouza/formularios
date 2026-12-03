import { lerArquivos } from "./arquivos";
import { PASTA, type RespostaPasta } from "./acesso";
import type { Pendencia } from "./pendencias";
import { emailDaCliente, lerResposta } from "./visao";

/**
 * O que o PastaVISA recebe quando a pasta é enviada (contrato de
 * `POST {PASTAVISA_URL}/api/integracao/formularios`, 03/12/2026). Nunca leva o CPF (nem máscara,
 * HMAC ou cifrado) nem o token. A `ref` dos arquivos vai porque o PastaVISA lê do mesmo Storage;
 * ele só aceita ref `supabase://<bucket>/.../formularios/...`.
 */
export function payloadDaPasta(r: RespostaPasta, pendencias: Pendencia[], enviadaEm: Date) {
  const arquivos = lerArquivos(r.arquivos);
  return {
    origemId: r.id,
    formulario: PASTA,
    enviadaEm: enviadaEm.toISOString(),
    compra: { nome: r.convite.nome, email: emailDaCliente(r), versao: r.convite.produto, vendaId: r.convite.refExterna },
    dados: lerResposta(r.dados),
    arquivos: Object.fromEntries(
      Object.entries(arquivos).map(([chave, lista]) => [chave, lista.map(({ nome, tipo, tamanho, ref }) => ({ nome, tipo, tamanho, ref }))])
    ),
    pendencias,
    aceiteEm: r.aceiteEm?.toISOString() ?? null,
    aceiteNome: r.aceiteNome,
  };
}
