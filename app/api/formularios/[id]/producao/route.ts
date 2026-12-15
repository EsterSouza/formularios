import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";
import { ENVIADA, respostaPorId } from "@/lib/pasta/acesso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A Ester marca que a pasta já está em produção quando a fez por fora e o PastaVISA não achou a
 * ligação sozinho (15/12/2026). Trava a resposta como o PastaVISA travaria; `emProducao: false` desfaz.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const marcar = ((await req.json().catch(() => null)) as { emProducao?: unknown } | null)?.emProducao !== false;
  const r = await respostaPorId(params.id);
  if (!r) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  const { count } = await prisma.resposta.updateMany({ where: { id: r.id, estado: ENVIADA }, data: { travadaEm: marcar ? r.travadaEm ?? new Date() : null } });
  if (!count) return NextResponse.json({ error: "A cliente ainda não enviou este formulário." }, { status: 409 });
  return NextResponse.json({ emProducao: marcar }, { headers: { "Cache-Control": "no-store" } });
}
