import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";
import { respostaPorId } from "@/lib/pasta/acesso";
import { DESTINO_PASTAVISA, entregarFila } from "@/lib/fila";
import { AGUARDANDO_VENDA, marcarNoErp, semVenda } from "@/lib/pasta/fixo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A Ester confirma o pagamento de um formulário do link fixo que não achou a venda sozinho (só
 * administradora). Com o número da venda do ERP, liga a ela; sem número, grava a confirmação.
 * O envio parado ("aguardando_venda") volta para a fila e segue para o PastaVISA.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;

  const corpo = (await req.json().catch(() => null)) as { venda?: unknown } | null;
  const venda = typeof corpo?.venda === "string" ? corpo.venda.trim().slice(0, 100) : "";
  const r = await respostaPorId(params.id);
  if (!r) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  if (!semVenda(r)) return NextResponse.json({ error: "Este formulário já está ligado a uma venda." }, { status: 409 });

  try {
    await prisma.$transaction([
      prisma.convite.update({ where: { id: r.convite.id }, data: { refExterna: venda || `confirmado-${r.id}` } }),
      prisma.evento.updateMany({
        where: { respostaId: r.id, destino: DESTINO_PASTAVISA, situacao: AGUARDANDO_VENDA },
        data: { situacao: "pendente" },
      }),
    ]);
  } catch {
    // Índice único (formulário + venda): a venda já tem outro formulário.
    return NextResponse.json({ error: "Essa venda já está ligada a outro formulário." }, { status: 409 });
  }
  if (venda) await marcarNoErp(venda);
  void entregarFila().catch(() => undefined);
  return NextResponse.json({ id: r.id, venda: venda || null }, { headers: { "Cache-Control": "no-store" } });
}
