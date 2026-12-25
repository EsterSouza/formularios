import { NextRequest, NextResponse } from "next/server";
import { limitar, SEM_CACHE } from "@/lib/acesso";
import { guardarDaPagina, lerDaPagina, segredoConfere } from "@/lib/diagnosticoDaPagina";
import { logFormulario } from "@/lib/pasta/acesso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Entrada das respostas das páginas de diagnóstico (lib/diagnosticoDaPagina.ts). Quem chama é o
 * servidor da página, com o segredo no cabeçalho `X-Form-Token`; o navegador da pessoa nunca chama.
 * Só cria: nada do que está guardado sai por aqui.
 */
export async function POST(req: NextRequest) {
  const responder = (corpo: object, status: number) => NextResponse.json(corpo, { status, headers: SEM_CACHE });
  const limite = limitar(req, "integracao-diagnostico", 60);
  if (limite) return limite;
  if (!segredoConfere(req.headers.get("x-form-token"))) return responder({ error: "Sem acesso." }, 401);
  const lida = lerDaPagina(await req.json().catch(() => null));
  if ("erro" in lida) return responder({ error: "Resposta fora do formato.", campo: lida.erro }, 422);
  try {
    const situacao = await guardarDaPagina(lida);
    return responder({ situacao }, situacao === "criada" ? 201 : 200);
  } catch (e) {
    logFormulario("integracao-diagnostico", 500, e);
    return responder({ error: "Não gravou. Tente de novo." }, 500);
  }
}
