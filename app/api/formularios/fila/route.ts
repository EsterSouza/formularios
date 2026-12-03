import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { entregarFila } from "@/lib/fila";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tenta de novo entregar ao PastaVISA o que ficou na fila (só administradora). */
export async function POST() {
  const negado = await requireAdmin();
  if (negado) return negado;
  return NextResponse.json(await entregarFila(), { headers: { "Cache-Control": "no-store" } });
}
