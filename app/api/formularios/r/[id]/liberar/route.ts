import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Libera um diagnóstico enviado para a cliente corrigir (07/12/2026, pedido da Ester). Enviado fica
 * só para leitura; daqui ele volta a "Preenchendo", com as respostas, e ela envia de novo pelo
 * mesmo link.
 */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const c = await prisma.convite.findUnique({
    where: { id: params.id },
    select: { formulario: { select: { especial: true } }, resposta: { select: { id: true } } },
  });
  if (!c || c.formulario.especial) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  const { count } = c.resposta
    ? await prisma.resposta.updateMany({ where: { id: c.resposta.id, estado: "enviada" }, data: { estado: "parcial" } })
    : { count: 0 };
  if (!count) return NextResponse.json({ error: "Este formulário não está enviado." }, { status: 409 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
