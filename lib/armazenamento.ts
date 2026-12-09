/**
 * Arquivos que a pessoa manda pelo formulário (copiado e enxugado de `lib/file-storage.ts` do
 * PastaVISA). Tudo vive numa área só, `storage/formularios/<id da resposta>/...`, e este módulo é
 * a única porta para o Storage. O driver sai da env `FILE_STORAGE_DRIVER`:
 * - `local` (computador): na pasta `storage/` do projeto, que o git ignora;
 * - `supabase` (produção hoje, e o padrão na Vercel sem a env): Supabase Storage do PastaVISA,
 *   bucket `SUPABASE_STORAGE_BUCKET` (padrão `pasta-visa`), ref `supabase://<bucket>/<chave>`;
 * - `s3` (destino): Garage da infra em `S3_ENDPOINT`, path-style, bucket `S3_BUCKET` (padrão
 *   `pastavisa`), ref `s3://<bucket>/<chave>`. Mesmas envs `S3_*` do PastaVISA.
 * A chave (`storage/formularios/...`) é a mesma nos dois mundos. A ref grava a forma do driver
 * ativo; na leitura as duas formas valem e quem busca o arquivo é o driver ativo. O PastaVISA só
 * aceita ref com o segmento `formularios/` quando recebe a resposta pela integração.
 */

import fs from "node:fs";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient } from "@supabase/supabase-js";

export const AREA = "storage/formularios/";

export type StorageDriver = "local" | "supabase" | "s3";
type Remoto = Exclude<StorageDriver, "local">;

/** Sem `FILE_STORAGE_DRIVER=s3`, é exatamente a escolha de antes: Supabase na Vercel, local fora. */
export function storageDriver(): StorageDriver {
  const pedido = (process.env.FILE_STORAGE_DRIVER || "").toLowerCase();
  if (pedido === "s3") return "s3";
  if (pedido === "supabase") return "supabase";
  const temSupabase = !!(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  return process.env.VERCEL && temSupabase ? "supabase" : "local";
}

export const safeStorageFileName = (nome: string) => nome.replace(/[^a-zA-Z0-9._-]/g, "_");

const caminhoLimpo = (nome: string) => nome.split(/[\\/]+/).filter(Boolean).map(safeStorageFileName).filter((p) => p !== "." && p !== "..").join("/");

/** Bucket de cada mundo. Os dois têm padrão, para conferir uma ref antiga sem as envs do outro. */
const bucketDe = (driver: Remoto) => (driver === "s3" ? process.env.S3_BUCKET || "pastavisa" : process.env.SUPABASE_STORAGE_BUCKET || "pasta-visa");

export type RefRemota = { driver: Remoto; bucket: string; caminho: string };

/** Lê `supabase://<bucket>/<chave>` e `s3://<bucket>/<chave>`; ref local (ou outra coisa) dá null. */
export function parseRef(ref: string | null | undefined): RefRemota | null {
  const m = /^(supabase|s3):\/\/([^/]+)\/(.+)$/i.exec(ref ?? "");
  return m ? { driver: m[1].toLowerCase() as Remoto, bucket: m[2], caminho: m[3] } : null;
}

/** A ref na forma do driver que grava. */
export const montarRef = (driver: Remoto, caminho: string) => `${driver === "s3" ? "s3" : "supabase"}://${bucketDe(driver)}/${caminho}`;

/** Ref remota conhecida: o bucket é o do mundo em que ela foi gravada e a chave está na área. */
function naArea(r: RefRemota): boolean {
  return r.bucket === bucketDe(r.driver) && r.caminho.startsWith(AREA) && !r.caminho.includes("..");
}

/**
 * Onde buscar a ref: sempre no driver ativo, com a mesma chave (a cópia para o Garage guarda as
 * chaves). Com o driver local (computador), vale o mundo em que a ref foi gravada.
 */
function alvoRemoto(r: RefRemota): { driver: Remoto; bucket: string; caminho: string } {
  const ativo = storageDriver();
  const driver = ativo === "local" ? r.driver : ativo;
  return { driver, bucket: bucketDe(driver), caminho: r.caminho };
}

function supabase() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error("Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para usar o Supabase Storage");
  return createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}

let clienteS3: { chave: string; cliente: S3Client } | null = null;

function s3(): S3Client {
  const endpoint = process.env.S3_ENDPOINT;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  if (!endpoint || !accessKeyId || !secretAccessKey) throw new Error("Configure S3_ENDPOINT, S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY para usar o storage S3");
  const region = process.env.S3_REGION || "garage";
  const chave = `${endpoint}|${region}|${accessKeyId}`;
  if (clienteS3?.chave !== chave) {
    clienteS3 = {
      chave,
      cliente: new S3Client({
        endpoint,
        region,
        forcePathStyle: true,
        credentials: { accessKeyId, secretAccessKey },
        // Sem checksum extra: o navegador não manda `x-amz-checksum-*` no PUT da URL assinada.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      }),
    };
  }
  return clienteS3.cliente;
}

const naoExisteNoS3 = (erro: unknown) => {
  const e = erro as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === "NotFound" || e?.name === "NoSuchKey" || e?.$metadata?.httpStatusCode === 404;
};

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
  const r = parseRef(ref);
  if (r) return naArea(r) && r.caminho.startsWith(area);
  return !/^[a-z]+:/i.test(ref) && ref.startsWith(area);
}

export async function saveStorageBuffer(caminho: string, buffer: Buffer, contentType?: string): Promise<string> {
  const relativo = `${AREA}${caminhoLimpo(caminho)}`;
  const driver = storageDriver();
  if (driver === "supabase") {
    const { error } = await supabase().storage.from(bucketDe("supabase")).upload(relativo, buffer, { contentType, upsert: true });
    if (error) throw new Error(`Falha ao enviar ao Supabase Storage: ${error.message}`);
    return montarRef("supabase", relativo);
  }
  if (driver === "s3") {
    try {
      await s3().send(new PutObjectCommand({ Bucket: bucketDe("s3"), Key: relativo, Body: buffer, ContentType: contentType || undefined }));
    } catch (erro) {
      throw new Error(`Falha ao enviar ao storage S3: ${erro instanceof Error ? erro.name : "erro"}`);
    }
    return montarRef("s3", relativo);
  }
  const local = arquivoLocal(relativo);
  if (!local) throw new Error("Caminho fora da área de formulários");
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, buffer);
  return relativo;
}

/** O Storage ativo aceita upload direto do navegador (arquivo acima do limite da rota). */
export function aceitaUploadDireto(): boolean {
  return storageDriver() !== "local";
}

/**
 * O que a rota devolve ao navegador para ele mandar o arquivo direto (`lib/uploadDireto.ts` usa):
 * - Supabase: os mesmos campos de sempre, para `uploadToSignedUrl`;
 * - S3: uma URL pré-assinada de PUT e os cabeçalhos que entraram na assinatura.
 */
export type EnvioDireto =
  | { supabaseUrl: string; supabaseAnonKey: string; bucket: string; path: string; token: string }
  | { url: string; headers: Record<string, string> };

const VALIDADE_DO_UPLOAD = 15 * 60;

/**
 * Upload direto do navegador para o Storage. `arquivo` é o tipo e o tamanho já conferidos pela
 * rota: no S3 os dois entram na assinatura, e o bucket recusa um PUT com outro tipo ou tamanho.
 * Devolve null quando falta a configuração pública do Supabase (a rota responde 503).
 */
export async function createSignedStorageUpload(
  caminho: string,
  arquivo: { tipo?: string; tamanho?: number } = {}
): Promise<{ ref: string; envio: EnvioDireto } | null> {
  const driver = storageDriver();
  const relativo = `${AREA}${caminhoLimpo(caminho)}`;
  if (driver === "supabase") {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseAnonKey) return null;
    const bucket = bucketDe("supabase");
    const { data, error } = await supabase().storage.from(bucket).createSignedUploadUrl(relativo);
    if (error || !data?.token) throw new Error("Falha ao preparar o upload no Supabase Storage");
    return { ref: montarRef("supabase", relativo), envio: { supabaseUrl, supabaseAnonKey, bucket, path: relativo, token: data.token } };
  }
  if (driver === "s3") {
    const tipo = arquivo.tipo || undefined;
    const tamanho = Number.isInteger(arquivo.tamanho) && arquivo.tamanho! > 0 ? arquivo.tamanho : undefined;
    const assinados = new Set<string>();
    if (tipo) assinados.add("content-type");
    if (tamanho) assinados.add("content-length");
    const url = await getSignedUrl(
      s3(),
      new PutObjectCommand({ Bucket: bucketDe("s3"), Key: relativo, ContentType: tipo, ContentLength: tamanho }),
      { expiresIn: VALIDADE_DO_UPLOAD, signableHeaders: assinados }
    );
    // O `Content-Length` o navegador manda sozinho, com o tamanho do arquivo.
    return { ref: montarRef("s3", relativo), envio: { url, headers: tipo ? { "Content-Type": tipo } : {} } };
  }
  throw new Error("Upload direto só com Storage remoto");
}

export async function readStorageBuffer(ref: string): Promise<Buffer> {
  const r = parseRef(ref);
  if (r) {
    if (!naArea(r)) throw new Error("Arquivo fora da área de formulários");
    const alvo = alvoRemoto(r);
    if (alvo.driver === "s3") {
      try {
        const saida = await s3().send(new GetObjectCommand({ Bucket: alvo.bucket, Key: alvo.caminho }));
        return Buffer.from(await saida.Body!.transformToByteArray());
      } catch {
        throw new Error("Arquivo não encontrado no storage S3");
      }
    }
    const { data, error } = await supabase().storage.from(alvo.bucket).download(alvo.caminho);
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
 * Storage remoto) volta null e o chamador usa a rota de arquivo.
 */
export async function signedStorageDownloads(refs: string[], segundos = 600): Promise<Array<string | null>> {
  const partes = refs.map((ref) => {
    const r = parseRef(ref);
    return r && naArea(r) ? r : null;
  });
  if (!partes.some(Boolean)) return refs.map(() => null);
  const driver = alvoRemoto(partes.find(Boolean)!).driver;
  if (driver === "s3") {
    try {
      const cliente = s3();
      return await Promise.all(
        partes.map((r) => (r ? getSignedUrl(cliente, new GetObjectCommand({ Bucket: bucketDe("s3"), Key: r.caminho }), { expiresIn: segundos }) : null))
      );
    } catch {
      throw new Error("Falha ao preparar os links de leitura no storage S3");
    }
  }
  const caminhos = partes.flatMap((r) => (r ? [r.caminho] : []));
  const { data, error } = await supabase().storage.from(bucketDe("supabase")).createSignedUrls(caminhos, segundos);
  if (error || !data) throw new Error("Falha ao preparar os links de leitura no Supabase Storage");
  const porCaminho = new Map(data.map((d) => [d.path, d.error ? null : d.signedUrl]));
  return partes.map((r) => (r ? porCaminho.get(r.caminho) ?? null : null));
}

export async function storageFileExists(ref: string): Promise<boolean> {
  try {
    const r = parseRef(ref);
    if (r) {
      const alvo = alvoRemoto(r);
      if (alvo.driver === "s3") {
        try {
          await s3().send(new HeadObjectCommand({ Bucket: alvo.bucket, Key: alvo.caminho }));
          return true;
        } catch (erro) {
          if (naoExisteNoS3(erro)) return false;
          throw erro;
        }
      }
      const pasta = path.posix.dirname(alvo.caminho);
      const nome = path.posix.basename(alvo.caminho);
      const { data, error } = await supabase().storage.from(alvo.bucket).list(pasta, { search: nome, limit: 1 });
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
  const r = parseRef(ref);
  if (r) {
    if (!naArea(r) || ref.includes("..")) throw new Error("Referência de arquivo fora da área de formulários");
    const alvo = alvoRemoto(r);
    if (alvo.driver === "s3") {
      try {
        await s3().send(new DeleteObjectCommand({ Bucket: alvo.bucket, Key: alvo.caminho }));
      } catch {
        throw new Error("Falha ao remover arquivo do storage S3");
      }
      return;
    }
    const { error } = await supabase().storage.from(alvo.bucket).remove([alvo.caminho]);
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
