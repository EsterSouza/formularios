import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { apagarConvite, fichaDoConvite } from "@/lib/painel";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Ficha de uma triagem: as respostas por etapa e o que ficou sem resposta. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const ficha = await fichaDoConvite(params.id);
  if (!ficha) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  return NextResponse.json(ficha, { headers: { "Cache-Control": "no-store, private" } });
}

/** Apaga a triagem de vez: arquivos, respostas e link. */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const c = await prisma.convite.findUnique({ where: { id: params.id }, include: { formulario: { select: { especial: true } } } });
  if (!c || c.formulario.especial) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  try {
    await apagarConvite(c.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(JSON.stringify({ rota: "painel/apagar", status: 500, erro: e instanceof Error ? e.name : typeof e }));
    return NextResponse.json({ error: "Não deu para apagar. Tente de novo." }, { status: 500 });
  }
}
