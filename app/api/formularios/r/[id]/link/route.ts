import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";
import { gerarToken, validadeDoLink } from "@/lib/pasta/acesso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Gera outro link para a mesma triagem. O anterior deixa de abrir na hora; as respostas continuam. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const c = await prisma.convite.findUnique({ where: { id: params.id }, include: { formulario: { select: { especial: true } } } });
  if (!c || c.formulario.especial) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  const { token, tokenHash, tokenCifrado } = gerarToken();
  await prisma.convite.update({ where: { id: c.id }, data: { tokenHash, tokenCifrado, expiraEm: validadeDoLink(), revogadoEm: null } });
  return NextResponse.json({ link: `${req.nextUrl.origin}/f/${token}` }, { headers: { "Cache-Control": "no-store" } });
}
