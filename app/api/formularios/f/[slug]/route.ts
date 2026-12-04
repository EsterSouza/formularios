import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { listaDoFormulario } from "@/lib/painel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lista de uma triagem: quem é e em que pé está, sem as respostas. */
export async function GET(_req: Request, { params }: { params: { slug: string } }) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const lista = await listaDoFormulario(params.slug);
  if (!lista) return NextResponse.json({ error: "Formulário não encontrado." }, { status: 404 });
  return NextResponse.json(lista, { headers: { "Cache-Control": "no-store, private" } });
}
