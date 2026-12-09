/**
 * Lado do navegador do upload direto (arquivo acima do limite da rota). A rota de arquivo devolve
 * `mode: "direct"` com o que `createSignedStorageUpload` preparou, e aqui o arquivo vai direto ao
 * Storage, sem passar pela função:
 * - S3 (`url`): PUT na URL pré-assinada, com os cabeçalhos que entraram na assinatura;
 * - Supabase (`token`): `uploadToSignedUrl`, como sempre.
 * Devolve true se o arquivo chegou.
 */
export type RespostaDoUploadDireto = {
  url?: string;
  headers?: Record<string, string>;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  bucket?: string;
  path?: string;
  token?: string;
};

export async function enviarDireto(d: RespostaDoUploadDireto, arquivo: File, tipo: string): Promise<boolean> {
  try {
    if (d.url) {
      const res = await fetch(d.url, { method: "PUT", headers: d.headers ?? {}, body: arquivo });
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
