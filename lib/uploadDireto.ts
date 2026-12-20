/**
 * Lado do navegador do upload direto (arquivo acima do limite da rota). A rota de arquivo devolve
 * `mode: "direct"` com o que `createSignedStorageUpload` preparou, e aqui o arquivo vai direto ao
 * Storage, sem passar pela função:
 * - S3 (`url`): PUT na URL pré-assinada, sem o tipo do arquivo. Com tipo, o navegador pergunta antes
 *   ao Storage por `content-type`, em minúsculas, e o Garage recusa: só libera `Content-Type`;
 * - Supabase (`token`): `uploadToSignedUrl`, como sempre.
 * Devolve true se o arquivo chegou.
 */
export type RespostaDoUploadDireto = {
  url?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  bucket?: string;
  path?: string;
  token?: string;
};

export async function enviarDireto(d: RespostaDoUploadDireto, arquivo: File, tipo: string): Promise<boolean> {
  try {
    if (d.url) {
      const res = await fetch(d.url, { method: "PUT", body: arquivo.slice() });
      return res.ok;
    }
    if (!d.supabaseUrl || !d.supabaseAnonKey || !d.bucket || !d.path || !d.token) return false;
    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(d.supabaseUrl, d.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await supabase.storage.from(d.bucket).uploadToSignedUrl(d.path, d.token, arquivo, { contentType: tipo || undefined });
    return !error;
  } catch {
    return false;
  }
}
