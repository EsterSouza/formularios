/**
 * Arquivos que a pessoa manda pelo formulário (copiado e enxugado de `lib/file-storage.ts` do
 * PastaVISA). Tudo vive numa área só, `storage/formularios/<id da resposta>/...`:
 * - local (computador): na pasta `storage/` do projeto, que o git ignora;
 * - produção: no Supabase Storage do PastaVISA (bucket `SUPABASE_STORAGE_BUCKET`, padrão
 *   `pasta-visa`), com ref `supabase://<bucket>/storage/formularios/...`. O PastaVISA só aceita
 *   ref com o segmento `formularios/` quando recebe a resposta pela integração.
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

export const AREA = "storage/formularios/";

export function storageDriver(): "local" | "supabase" {
  if ((process.env.FILE_STORAGE_DRIVER || "").toLowerCase() === "supabase") return "supabase";
  const temSupabase = !!(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  return process.env.VERCEL && temSupabase ? "supabase" : "local";
}

export const safeStorageFileName = (nome: string) => nome.replace(/[^a-zA-Z0-9._-]/g, "_");

const caminhoLimpo = (nome: string) => nome.split(/[\\/]+/).filter(Boolean).map(safeStorageFileName).filter((p) => p !== "." && p !== "..").join("/");

const bucket = () => process.env.SUPABASE_STORAGE_BUCKET || "pasta-visa";

function partesSupabase(ref: string): { bucket: string; caminho: string } | null {
  const m = /^supabase:\/\/([^/]+)\/(.+)$/i.exec(ref);
  return m ? { bucket: m[1], caminho: m[2] } : null;
}

function supabase() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error("Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para usar o Supabase Storage");
  return createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Arquivo local da ref, sempre dentro de `storage/formularios/`; null se aponta para fora. */
function arquivoLocal(ref: string): string | null {
  const raiz = path.resolve(process.cwd(), AREA);
  const alvo = path.resolve(process.cwd(), ref.replace(/\\/g, "/"));
  return alvo.startsWith(raiz + path.sep) ? alvo : null;
}

/**
 * A ref é desta resposta: dentro de `storage/formularios/<id>/`, no bucket certo, sem "..".
 * Serve para o envio não aceitar arquivo de outra pessoa nem de outra área.
 */
export function refDaResposta(ref: string | null | undefined, respostaId: string): boolean {
  if (!ref || ref.includes("..") || ref.includes("\\")) return false;
  const area = `${AREA}${respostaId}/`;
  const s = partesSupabase(ref);
  if (s) return s.bucket === bucket() && s.caminho.startsWith(area);
  return !/^[a-z]+:/i.test(ref) && ref.startsWith(area);
}

export async function saveStorageBuffer(caminho: string, buffer: Buffer, contentType?: string): Promise<string> {
  const relativo = `${AREA}${caminhoLimpo(caminho)}`;
  if (storageDriver() === "supabase") {
    const { error } = await supabase().storage.from(bucket()).upload(relativo, buffer, { contentType, upsert: true });
    if (error) throw new Error(`Falha ao enviar ao Supabase Storage: ${error.message}`);
    return `supabase://${bucket()}/${relativo}`;
  }
  const local = arquivoLocal(relativo);
  if (!local) throw new Error("Caminho fora da área de formulários");
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, buffer);
  return relativo;
}

/** Upload direto do navegador para o Supabase (arquivo acima do limite da rota). */
export async function createSignedStorageUpload(caminho: string) {
  if (storageDriver() !== "supabase") throw new Error("Upload direto só com o Supabase Storage");
  const relativo = `${AREA}${caminhoLimpo(caminho)}`;
  const { data, error } = await supabase().storage.from(bucket()).createSignedUploadUrl(relativo);
  if (error || !data?.token) throw new Error("Falha ao preparar o upload no Supabase Storage");
  return { bucket: bucket(), path: relativo, token: data.token, ref: `supabase://${bucket()}/${relativo}` };
}

export async function readStorageBuffer(ref: string): Promise<Buffer> {
  const s = partesSupabase(ref);
  if (s) {
    if (!ref.includes(`/${AREA}`)) throw new Error("Arquivo fora da área de formulários");
    const { data, error } = await supabase().storage.from(s.bucket).download(s.caminho);
    if (error) throw new Error("Arquivo não encontrado no Supabase Storage");
    return Buffer.from(await data.arrayBuffer());
  }
  const local = arquivoLocal(ref);
  if (!local) throw new Error("Arquivo fora da área de formulários");
  return fs.readFileSync(local);
}

/**
 * Links de leitura que vencem em poucos minutos, para o navegador da Ester baixar direto do
 * Storage sem passar pela função (que recusa resposta grande). Na ordem das refs; ref local (sem
 * Supabase) volta null e o chamador usa a rota de arquivo.
 */
export async function signedStorageDownloads(refs: string[], segundos = 600): Promise<Array<string | null>> {
  const partes = refs.map((ref) => (ref.includes(`/${AREA}`) ? partesSupabase(ref) : null));
  const caminhos = partes.flatMap((s) => (s && s.bucket === bucket() ? [s.caminho] : []));
  if (!caminhos.length) return refs.map(() => null);
  const { data, error } = await supabase().storage.from(bucket()).createSignedUrls(caminhos, segundos);
  if (error || !data) throw new Error("Falha ao preparar os links de leitura no Supabase Storage");
  const porCaminho = new Map(data.map((d) => [d.path, d.error ? null : d.signedUrl]));
  return partes.map((s) => (s && s.bucket === bucket() ? porCaminho.get(s.caminho) ?? null : null));
}

export async function storageFileExists(ref: string): Promise<boolean> {
  try {
    const s = partesSupabase(ref);
    if (s) {
      const pasta = path.posix.dirname(s.caminho);
      const nome = path.posix.basename(s.caminho);
      const { data, error } = await supabase().storage.from(s.bucket).list(pasta, { search: nome, limit: 1 });
      return !error && !!data?.some((item) => item.name === nome);
    }
    const local = arquivoLocal(ref);
    return !!local && fs.existsSync(local);
  } catch {
    return false;
  }
}

/** Apaga só dentro da área de formulários; ref de fora faz a função lançar em vez de apagar. */
export async function deleteFormularioFile(ref: string | null | undefined): Promise<void> {
  if (!ref) return;
  const s = partesSupabase(ref);
  if (s) {
    if (s.bucket !== bucket() || !s.caminho.startsWith(AREA) || ref.includes("..")) throw new Error("Referência de arquivo fora da área de formulários");
    const { error } = await supabase().storage.from(s.bucket).remove([s.caminho]);
    if (error) throw new Error("Falha ao remover arquivo do Supabase Storage");
    return;
  }
  const local = arquivoLocal(ref);
  if (!local) throw new Error("Referência de arquivo fora da área de formulários");
  if (fs.existsSync(local)) fs.unlinkSync(local);
}

/**
 * `Content-Disposition` seguro: nome com caractere fora do Latin-1 quebraria o cabeçalho, então
 * vai um nome ASCII de reserva e o nome real em `filename*`.
 */
export function contentDispositionHeader(nome: string): string {
  // eslint-disable-next-line no-control-regex
  const ascii = nome.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "'");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`;
}
