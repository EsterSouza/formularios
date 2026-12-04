import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { respostaPorId } from "@/lib/pasta/acesso";
import { visaoInterna } from "@/lib/pasta/interna";
import { apagarConvite } from "@/lib/painel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** O formulário inteiro para a Ester ler, por etapa (só administradora). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const r = await respostaPorId(params.id);
  if (!r) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  return NextResponse.json(visaoInterna(r), { headers: { "Cache-Control": "no-store, private" } });
}

/** Apaga o formulário da pasta de vez: arquivos, respostas, fila de envio e link. */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const r = await respostaPorId(params.id);
  if (!r) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  try {
    await apagarConvite(r.convite.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(JSON.stringify({ rota: "painel/apagar", status: 500, erro: e instanceof Error ? e.name : typeof e }));
    return NextResponse.json({ error: "Não deu para apagar. Tente de novo." }, { status: 500 });
  }
}
