import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";
import { gerarToken, respostaPorId, validadeDoLink } from "@/lib/pasta/acesso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Gera outro link para o mesmo formulário. O anterior deixa de abrir na hora; o rascunho continua.
 * Serve para link vencido ou extraviado, e zera a trava de tentativas de CPF.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const r = await respostaPorId(params.id);
  if (!r) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });

  const { token, tokenHash, tokenCifrado } = gerarToken();
  const convite = await prisma.convite.update({
    where: { id: r.convite.id },
    data: { tokenHash, tokenCifrado, expiraEm: validadeDoLink(), revogadoEm: null, liberarErros: 0, liberarBloqueadoAte: null },
  });
  return NextResponse.json(
    { id: r.id, link: `${req.nextUrl.origin}/pasta/${token}`, expiraEm: convite.expiraEm },
    { headers: { "Cache-Control": "no-store" } }
  );
}
