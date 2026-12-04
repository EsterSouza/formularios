import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { resumoDoCatalogo } from "@/lib/painel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Página inicial do painel: cada formulário com o link fixo e os números. */
export async function GET() {
  const negado = await requireAdmin();
  if (negado) return negado;
  return NextResponse.json({ formularios: await resumoDoCatalogo() }, { headers: { "Cache-Control": "no-store, private" } });
}
