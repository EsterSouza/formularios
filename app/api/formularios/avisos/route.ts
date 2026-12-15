import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/authorization";
import { canalLigado, chavesVapid, lerAvisado } from "@/lib/avisos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVADO = { "Cache-Control": "no-store, private" };

/** Quem é avisado quando uma cliente envia um formulário. */
export async function GET() {
  const negado = await requireAdmin();
  if (negado) return negado;
  const avisados = await prisma.avisado.findMany({ orderBy: { criadoEm: "asc" }, select: { id: true, canal: true, destino: true, nome: true, quais: true } });
  return NextResponse.json(
    { avisados, chavePublica: chavesVapid()?.publicKey ?? null, ligados: { push: canalLigado("push"), email: canalLigado("email"), whatsapp: canalLigado("whatsapp") } },
    { headers: PRIVADO }
  );
}

/** Cadastra ou atualiza (mesmo endereço) quem recebe. */
export async function POST(req: NextRequest) {
  const negado = await requireAdmin();
  if (negado) return negado;
  const a = lerAvisado(await req.json().catch(() => null));
  if (typeof a === "string") return NextResponse.json({ error: a }, { status: 400 });
  const { id } = await prisma.avisado.upsert({ where: { destino: a.destino }, create: a, update: a, select: { id: true } });
  return NextResponse.json({ id }, { status: 201, headers: PRIVADO });
}
