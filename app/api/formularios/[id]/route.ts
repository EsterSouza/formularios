import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { respostaPorId } from "@/lib/pasta/acesso";
import { visaoInterna } from "@/lib/pasta/interna";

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
