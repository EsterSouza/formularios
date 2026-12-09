/**
 * Arquivos que a cliente manda pelo formulário. Cada um entra numa "chave" (o
 * campo da tela) e só o servidor grava a referência no Storage. A cliente nunca
 * informa caminho: ela manda a chave e o nome, e o caminho nasce aqui, dentro
 * de `storage/formularios/<id da resposta>/`.
 */

import { safeStorageFileName } from "@/lib/armazenamento";
import { ARQUIVOS_ILPI } from "@/lib/pasta/ilpi";
import { ARQUIVOS_ALIMENTACAO } from "@/lib/pasta/alimentacao";
import { ARQUIVOS_ODONTO } from "@/lib/pasta/odontologia";

export interface ArquivoFormulario {
  ref: string;
  nome: string;
  tipo: string;
  tamanho: number;
  em: string;
}

export type ArquivosFormulario = Record<string, ArquivoFormulario[]>;

const IMAGEM_OU_PDF = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
const TERMO_PROPRIO =
  /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/;

/**
 * Campos de arquivo da tela. `et<id>` é a foto da etiqueta de cada aparelho. Desde 09/12/2026 (pedido
 * da Ester) todo campo aceita foto, PDF e Word; só a logo (vai no documento), a assinatura e a
 * etiqueta ficam em imagem ou PDF.
 */
const CHAVES_FIXAS: Record<string, RegExp> = {
  // Fotos do espaço num campo só, na ordem que a cliente quiser (03/12). As chaves por
  // ambiente abaixo ficam para rascunhos antigos.
  espaco: TERMO_PROPRIO,
  fachada: TERMO_PROPRIO,
  recepcao: TERMO_PROPRIO,
  salas: TERMO_PROPRIO,
  banheiro: TERMO_PROPRIO,
  dml: TERMO_PROPRIO,
  abrigo: TERMO_PROPRIO,
  refri: TERMO_PROPRIO,
  projeto: TERMO_PROPRIO,
  obra: TERMO_PROPRIO,
  logo: /^(image\/(jpeg|png|webp|svg\+xml)|application\/pdf)$/,
  rubrica: /^image\/png$/,
  termos: TERMO_PROPRIO,
  // ILPI (04/12): documentos da casa e o anexo de cada assunto aceitam foto, PDF e Word;
  // planta e cronograma também (09/12/2026: uma cliente tentou mandar o plano de trabalho e o
  // cronograma em Word e o formulário recusou).
  ...Object.fromEntries(Object.keys(ARQUIVOS_ILPI).map((chave) => [chave, TERMO_PROPRIO])),
  ilpiPlanta: TERMO_PROPRIO,
  ilpiCronograma: TERMO_PROPRIO,
  // Serviço de alimentação (05/12): o anexo de cada assunto aceita foto, PDF e Word.
  ...Object.fromEntries(Object.keys(ARQUIVOS_ALIMENTACAO).map((chave) => [chave, TERMO_PROPRIO])),
  // Odontologia (07/12): licença, rótulos e laudo do raio X em foto, PDF ou Word.
  ...Object.fromEntries(Object.keys(ARQUIVOS_ODONTO).map((chave) => [chave, TERMO_PROPRIO])),
  // Lista da equipe: também planilha (Excel e CSV).
  ilpiEquipe:
    /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|application\/vnd\.ms-excel|text\/csv)$/,
  alimEquipe:
    /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet)|application\/vnd\.ms-excel|text\/csv)$/,
};

const CHAVE_ETIQUETA = /^et[a-z0-9]{1,12}$/;

/** Teto por arquivo, o mesmo do Storage (50 MB). Foto de celular passa de 4 MB; projeto em PDF pode passar de 10. */
export const TAMANHO_MAXIMO = 50 * 1024 * 1024;
/** Pelo corpo da requisição a Vercel recusa acima de ~4,5 MB; maior vai por upload direto. */
export const TAMANHO_MAXIMO_DIRETO_NA_ROTA = 4 * 1024 * 1024;
export const ARQUIVOS_POR_CHAVE = 20;
/** Fotos do espaço: todos os ambientes entram no mesmo campo. */
const ARQUIVOS_DO_ESPACO = 60;
export const ARQUIVOS_POR_FORMULARIO = 120;

export function tipoAceito(chave: string, tipo: string): boolean {
  const regra = CHAVES_FIXAS[chave] ?? (CHAVE_ETIQUETA.test(chave) ? IMAGEM_OU_PDF : null);
  return !!regra && regra.test(tipo);
}

export function chaveValida(chave: unknown): chave is string {
  return typeof chave === "string" && (chave in CHAVES_FIXAS || CHAVE_ETIQUETA.test(chave));
}

/** Recusa o arquivo antes de tocar no Storage. Devolve a mensagem para a cliente. */
export function conferirArquivo(
  arquivos: ArquivosFormulario,
  chave: unknown,
  tipo: unknown,
  tamanho: unknown
): string | null {
  if (!chaveValida(chave)) return "Campo de arquivo desconhecido.";
  if (typeof tipo !== "string" || !tipoAceito(chave, tipo)) return "Tipo de arquivo não aceito neste campo.";
  if (typeof tamanho !== "number" || !Number.isFinite(tamanho) || tamanho <= 0) return "Arquivo vazio.";
  if (tamanho > TAMANHO_MAXIMO) return "Arquivo grande demais. O limite é 50 MB.";
  const total = Object.values(arquivos).reduce((soma, lista) => soma + lista.length, 0);
  if (total >= ARQUIVOS_POR_FORMULARIO) return "Limite de arquivos do formulário atingido.";
  const teto = chave === "espaco" ? ARQUIVOS_DO_ESPACO : ARQUIVOS_POR_CHAVE;
  if (chave !== "rubrica" && (arquivos[chave]?.length ?? 0) >= teto) {
    return "Limite de arquivos deste campo atingido.";
  }
  return null;
}

/** Caminho dentro da área `formularios`, sempre debaixo do id da resposta. */
export function caminhoArquivo(respostaId: string, chave: string, nome: string): string {
  const unico = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const limpo = safeStorageFileName(nome).replace(/^\.+/, "").slice(-80) || "arquivo";
  return `${respostaId}/${chave}/${unico}_${limpo}`;
}

/** A rubrica é uma só: a nova substitui a anterior. O resto acumula. */
export function registrarArquivo(
  arquivos: ArquivosFormulario,
  chave: string,
  arquivo: ArquivoFormulario
): ArquivosFormulario {
  const lista = chave === "rubrica" ? [] : arquivos[chave] ?? [];
  return { ...arquivos, [chave]: [...lista, arquivo] };
}

/** O campo `arquivos` da resposta (JSON no banco); qualquer coisa estranha vira vazio. */
export function lerArquivos(valor: unknown): ArquivosFormulario {
  return valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as ArquivosFormulario) : {};
}
