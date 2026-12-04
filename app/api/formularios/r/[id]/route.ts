import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { fichaDoConvite } from "@/lib/painel";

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
