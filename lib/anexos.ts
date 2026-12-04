/**
 * Arquivos dos formulários do motor genérico (04/12/2026: planta e intimação no diagnóstico).
 * A chave é o id de um campo `arquivo` da versão que a pessoa responde; o caminho nasce no
 * servidor, debaixo de `storage/formularios/<id da resposta>/`, igual à pasta.
 */
import type { Definicao } from "./definicao";
import type { ArquivosFormulario } from "./pasta/arquivos";

/** Planta em PDF passa fácil de 20 MB. 50 MB é o limite padrão do Supabase Storage do projeto. */
export const TAMANHO_MAXIMO_ANEXO = 50 * 1024 * 1024;
export const ANEXOS_POR_CAMPO = 20;
export const ANEXOS_POR_RESPOSTA = 60;

const ACEITOS =
  /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/;

export const campoDeArquivo = (def: Definicao, chave: unknown): chave is string =>
  typeof chave === "string" && def.etapas.some((e) => e.campos.some((c) => c.id === chave && c.tipo === "arquivo"));

/** Recusa antes de tocar no Storage. Devolve a mensagem para quem responde. */
export function conferirAnexo(def: Definicao, arquivos: ArquivosFormulario, chave: unknown, tipo: unknown, tamanho: unknown): string | null {
  if (!campoDeArquivo(def, chave)) return "Campo de arquivo desconhecido.";
  if (typeof tipo !== "string" || !ACEITOS.test(tipo)) return "Mande em PDF, foto ou Word.";
  if (typeof tamanho !== "number" || !Number.isFinite(tamanho) || tamanho <= 0) return "Arquivo vazio.";
  if (tamanho > TAMANHO_MAXIMO_ANEXO) return "Arquivo grande demais. O limite é 50 MB.";
  const total = Object.values(arquivos).reduce((soma, lista) => soma + lista.length, 0);
  if (total >= ANEXOS_POR_RESPOSTA) return "Limite de arquivos do formulário atingido.";
  if ((Object.hasOwn(arquivos, chave) ? arquivos[chave].length : 0) >= ANEXOS_POR_CAMPO) return "Limite de arquivos deste campo atingido.";
  return null;
}
