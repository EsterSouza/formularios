import { NextRequest, NextResponse } from "next/server";
import { respostaPorToken, limitar, logFormulario, naoEncontrado, SEM_CACHE } from "@/lib/pasta/acesso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: { token: string } };
type Aparelho = { nome: string; registro: string; empresa: string | null; situacao: string; tom: string };

/**
 * Busca de aparelho pelo nome ou pelo registro (PV-037). A base é a consulta Anvisa do
 * InspecVISA (dados abertos, recarregada por semana), chamada pelo servidor com a chave de
 * serviço do PastaVISA (as mesmas variáveis INSPECVISA_* valem aqui). Sem a base configurada, responde lista vazia e a cliente digita à mão.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const limite = limitar(req, "aparelhos");
  if (limite) return limite;
  try {
    const resposta = await respostaPorToken(params.token);
    if (!resposta) return naoEncontrado();

    const termo = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 80);
    if (termo.length < 3) return NextResponse.json({ aparelhos: [] }, { headers: SEM_CACHE });

    const url = process.env.INSPECVISA_SUPABASE_URL;
    const anon = process.env.INSPECVISA_SUPABASE_ANON_KEY;
    const chave = process.env.INSPECVISA_CHAVE_CONSULTA;
    if (!url || !anon || !chave) return NextResponse.json({ aparelhos: [], indisponivel: true }, { headers: SEM_CACHE });

    const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/anvisa_buscar_aparelho`, {
      method: "POST",
      // No Supabase compartilhado a função mora no schema `inspecvisa`, e não no padrão da API.
      headers: { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json", "Content-Profile": "inspecvisa" },
      body: JSON.stringify({ p_termo: termo, p_chave: chave }),
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) {
      logFormulario("aparelhos", res.status, new Error("consulta Anvisa indisponível"));
      return NextResponse.json({ aparelhos: [], indisponivel: true }, { headers: SEM_CACHE });
    }
    const dados = (await res.json()) as { aparelhos?: Aparelho[]; aproximado?: boolean; base?: string };
    return NextResponse.json({ aparelhos: dados.aparelhos ?? [], aproximado: dados.aproximado === true, base: dados.base ?? null }, { headers: SEM_CACHE });
  } catch (erro) {
    logFormulario("aparelhos", 500, erro);
    return NextResponse.json({ aparelhos: [], indisponivel: true }, { headers: SEM_CACHE });
  }
}
